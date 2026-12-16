# Six-second demonstration clip

[Download us101.mp4](us101.mp4) and choose a **vertical line at 50%** in the traffic analyser. Vehicles travel horizontally through the image. The clip demonstrates the complete upload, decoding, detection and counting path. It is too short to estimate representative daily traffic.

The source is southbound camera 1, 07:50–08:05 on 15 June 2005, from the US Federal Highway Administration Next Generation Simulation (NGSIM) project. RoadFix-AI adapted the start of the source video to a silent six-second, 320 × 240 central crop at 10 fps. Vehicles are visible from above, with no readable licence plates or faces. The adapted clip is shared under the same CC BY-SA 4.0 licence. Credit the US Department of Transportation, Federal Highway Administration, NGSIM project. [US-101 video catalog and licence](https://catalog.data.gov/dataset/next-generation-simulation-ngsim-program-us-101-videos) · [Agency download](https://data.transportation.gov/d/4qzi-thur) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

To regenerate from the extracted source archive using FFmpeg:

```sh
ffmpeg -i sb-camera1-0750am-0805am.avi -an -vf "crop=320:240:160:120,fps=10,setpts=PTS-STARTPTS" -frames:v 60 -c:v libx264 -pix_fmt yuv420p -preset medium -crf 20 -movflags faststart us101.mp4
```

