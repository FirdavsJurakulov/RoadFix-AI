"""Train exposure-offset count models and evaluate whole-authority holdouts."""
import json
import math
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd
import torch
from sklearn.linear_model import PoissonRegressor
from sklearn.metrics import mean_absolute_error, mean_poisson_deviance, ndcg_score
from sklearn.model_selection import GroupKFold
from torch import nn

ROOT = Path(__file__).resolve().parent
CATEGORIES = ["PA", "TA", "PM", "TM"]
FEATURES = ["logAadf", "logLength", "goodsShare", "busShare", "motorcycleShare", "cycleShare"]
SEED = 3210


def raw_features(df):
    return np.column_stack([np.log(df.aadf), np.log(df.lengthKm), df[FEATURES[2:]].to_numpy()])


def scaler(x):
    lo, hi = np.quantile(x, [.01, .99], axis=0)
    clipped = np.clip(x, lo, hi)
    return {"low":lo, "high":hi, "mean":clipped.mean(axis=0), "scale":np.maximum(clipped.std(axis=0), 1e-6)}


def transform(x, stats):
    return (np.clip(x, stats["low"], stats["high"]) - stats["mean"]) / stats["scale"]


class RateNet(nn.Module):
    def __init__(self, features=6):
        super().__init__()
        self.category = nn.Embedding(len(CATEGORIES), 3)
        self.layers = nn.Sequential(nn.Linear(features+3, 16), nn.ReLU(), nn.Linear(16, 8),
                                    nn.ReLU(), nn.Linear(8, 1))

    def forward(self, values, categories):
        joined = torch.cat([values, self.category(categories)], dim=1)
        return self.layers(joined).squeeze(1).clamp(-8, 8)


def train_network(x, cat, y, exposure):
    torch.manual_seed(SEED)
    model = RateNet(x.shape[1])
    model.layers[-1].bias.data.fill_(np.log(y.sum()/exposure.sum()))
    model.layers[-1].weight.data.zero_()
    optimizer = torch.optim.AdamW(model.parameters(), lr=.003, weight_decay=.02)
    values = torch.tensor(x, dtype=torch.float32)
    categories = torch.tensor(cat, dtype=torch.long)
    log_exposure = torch.tensor(np.log(exposure), dtype=torch.float32)
    target = torch.tensor(y, dtype=torch.float32)
    # Fixed epochs and architecture for every fold. No outer labels used to stop.
    for _ in range(45):
        for idx in torch.randperm(len(y)).split(256):
            log_count = model(values[idx], categories[idx]) + log_exposure[idx]
            loss = (log_count.exp() - target[idx] * log_count).mean()
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
    return model.eval()


@torch.no_grad()
def net_rate(model, x, cat):
    return model(torch.tensor(x, dtype=torch.float32), torch.tensor(cat, dtype=torch.long)).exp().numpy()


def decile_precision(truth, score, k):
    # Fractional membership across ties gives the expected overlap of two
    # top-k sets under uniform random ordering of equally scored segments.
    def membership(values):
        threshold = np.partition(values, -k)[-k]
        above = values > threshold
        tied = values == threshold
        return above.astype(float) + tied*(k-above.sum())/tied.sum()
    return (membership(truth)*membership(score)).sum()/k


def metrics(truth, exposure, count, rate_score, count_score):
    k = max(1, math.ceil(.1*len(truth)))
    rate = truth/exposure
    return {"poisson_deviance":mean_poisson_deviance(truth, count),
            "count_mae":mean_absolute_error(truth, count), "precision_at_10pct_rate":decile_precision(rate, rate_score, k),
            "ndcg_at_10pct_rate":ndcg_score(rate[None], rate_score[None], k=k),
            "precision_at_10pct_count":decile_precision(truth, count_score, k),
            "ndcg_at_10pct_count":ndcg_score(truth[None], count_score[None], k=k),
            "observed_to_predicted":truth.sum()/count.sum()}


def dump(path, value):
    def convert(item):
        if isinstance(item, np.ndarray):
            return item.tolist()
        return item.item()
    path.write_text(json.dumps(value, indent=2, default=convert, allow_nan=False)+"\n", encoding="utf-8")


def main():
    torch.set_num_threads(1)
    df = pd.read_csv(ROOT/"cohort.csv.gz")
    x = raw_features(df)
    cat = df.category.map({v:i for i,v in enumerate(CATEGORIES)}).to_numpy()
    y = df.ksi.to_numpy()
    exposure = df.exposure.to_numpy()
    authorities = df.authorityId.to_numpy()
    folds = GroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    model_names = ["volume", "constant_rate", "glm", "lightgbm", "mlp", "mlp_no_mix"]
    oof = {key:np.zeros((len(df),3)) for key in model_names}
    fold_ids = np.zeros(len(df), dtype=int)
    records = []
    for f, (train, test) in enumerate(folds.split(x, y, authorities), start=1):
        assert not set(authorities[train]).intersection(authorities[test])
        fold_ids[test] = f
        scale = scaler(x[train])
        xt, xv = transform(x[train],scale), transform(x[test],scale)
        xt_full = np.column_stack([xt, np.eye(4)[cat[train]]])
        xv_full = np.column_stack([xv, np.eye(4)[cat[test]]])
        y_t, e_t, e_v = y[train], exposure[train], exposure[test]
        risk = y_t/e_t
        models = {
            "glm": PoissonRegressor(alpha=.025,max_iter=500),
            "lightgbm": lgb.LGBMRegressor(objective="poisson", n_estimators=90, num_leaves=7,
                                           learning_rate=.04, min_child_samples=70, reg_lambda=.2,
                                           random_state=SEED, n_jobs=1, verbosity=-1),
        }
        rates = {}
        for name, model in models.items():
            model.fit(xt_full,risk,sample_weight=e_t)
            rates[name] = model.predict(xv_full) if name=="glm" else model.booster_.predict(xv_full, num_threads=1)
        for name, n_features in [("mlp",6),("mlp_no_mix",2)]:
            net = train_network(xt[:, :n_features], cat[train], y_t, e_t)
            rates[name] = net_rate(net, xv[:, :n_features], cat[test])
        rates["constant_rate"] = np.full(len(test),y_t.sum()/e_t.sum())
        volume = df.aadf.to_numpy()
        volume_count = volume[test]*y_t.sum()/volume[train].sum()
        preds = {key:(r*e_v,r,r*e_v) for key,r in rates.items()}
        preds["volume"] = (volume_count, volume[test], volume[test])
        scores = {}
        for name, arrays in preds.items():
            oof[name][test] = np.column_stack(arrays)
            scores[name] = metrics(y[test], e_v, *arrays)
        records.append({"fold":f,"n_train":len(train),"n_test":len(test),
                        "test_authorities":len(np.unique(authorities[test])), "test_ksi":y[test].sum(),"models":scores})
    pooled = {name:metrics(y, exposure, *pred.T) for name,pred in oof.items()}
    scale = scaler(x)
    model = train_network(transform(x,scale),cat,y,exposure)
    rates = net_rate(model,transform(x,scale),cat)
    bands = np.quantile(rates,[1/3,2/3])
    def parameters(network, scaling):
        return {"scale":scaling, "embedding":network.category.weight.detach().numpy(),
                "layers":[{"weight":layer.weight.detach().numpy(), "bias":layer.bias.detach().numpy()}
                          for layer in network.layers if isinstance(layer, nn.Linear)]}

    weights = {"schema":1, "model":"Offset MLP", "features":FEATURES, "categories":CATEGORIES,
               **parameters(model, scale), "bandThresholds":bands,
               "rateUnit":"matched KSI collisions per 100 million motor vehicle-km"}
    # Resample authorities, keeping every link of each sampled authority. These
    # percentiles describe fitted-rate instability under GB authority sampling.
    rng = np.random.default_rng(SEED)
    unique_authorities = np.unique(authorities)
    by_authority = {group:np.flatnonzero(authorities==group) for group in unique_authorities}
    bootstraps = []
    for _ in range(32):
        selected = rng.choice(unique_authorities, size=len(unique_authorities), replace=True)
        ids = np.concatenate([by_authority[group] for group in selected])
        scale_b = scaler(x[ids])
        net = train_network(transform(x[ids],scale_b),cat[ids],y[ids],exposure[ids])
        bootstraps.append(parameters(net, scale_b))
    weights["bootstraps"] = bootstraps
    dump(ROOT/"model.json", weights)
    oof_frame = pd.DataFrame({"count_point_id":df.count_point_id,"fold":fold_ids})
    for name,pred in oof.items():
        oof_frame[name+"_count"] = pred[:,0]
        oof_frame[name+"_rank_score"] = pred[:,1]
    oof_frame.to_csv(ROOT/"oof.csv.gz",index=False,float_format="%.8g",lineterminator="\n",
                     compression={"method":"gzip","mtime":0})
    diagnostics = {}
    for slice_name, mask in {"all":np.ones(len(df),dtype=bool), "none_counted":df.countedYears.eq(0),
                             "some_counted":df.countedYears.gt(0), "PA":df.category.eq("PA"),
                             "TA":df.category.eq("TA"), "TM":df.category.eq("TM"),"PM":df.category.eq("PM")}.items():
        observed = y[mask]
        pred = oof["mlp"][mask,0]
        diagnostics[slice_name] = {"links":len(pred), "observed":observed.sum(),"predicted":pred.sum(),
                                  "deviance":mean_poisson_deviance(observed,pred),"mae":mean_absolute_error(observed,pred)}
    test_vectors = []
    for i in [0, len(df)//2, len(df)-1]:
        s = df.iloc[i]
        test_vectors.append({"input":s[["aadf","lengthKm","category",*FEATURES[2:]]].to_dict(),
                             "rate":float(rates[i])})
    dump(ROOT/"parity.json",test_vectors)
    dump(ROOT/"metrics.json",{"seed":SEED, "folds":records, "pooled":pooled, "mlp_diagnostics":diagnostics,
                              "mean_across_folds":{name:{metric:np.mean([r["models"][name][metric] for r in records])
                                                         for metric in pooled[name]} for name in pooled}})
    print(pd.DataFrame(pooled).T.round(4).to_string())


if __name__=="__main__":
    main()
