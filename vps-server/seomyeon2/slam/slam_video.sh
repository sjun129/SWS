#!/bin/bash
# One video -> SLAM segments traj/<v>_sNN.txt, restarting after tracking loss (see run_slam.py).
# Guard: each segment gets at most 25 min (timeout); after a timeout the next segment starts 1 s after the last
# progress mark (<out>.progress, written every 30 frames), so one bad stretch cannot stall the whole run.
# cd ~/slam/MASt3R-SLAM && nohup bash ../slam_video.sh v5194 [start_frame] [first_seg] > ~/vps/data/seomyeon2/slam/v5194.log 2>&1 < /dev/null &
v=$1; D=~/vps/data/seomyeon2/slam; start=${2:-0}; seg=${3:-0}
N=$(ls $D/frames/$v | wc -l)
[ "$start" = 0 ] && rm -f $D/traj/${v}_s*.txt
while [ $start -lt $N ]; do
  s=$(printf %02d $seg); out=$D/traj/${v}_s$s.txt
  timeout 1500 ../env/bin/python ../run_slam.py $D/frames/$v $out --start $start > $D/${v}_s$s.log 2>&1; rc=$?
  grep -a "^DONE" $D/${v}_s$s.log
  lost=$(grep -a "^LOST" $D/${v}_s$s.log | awk '{print $2}')
  if [ $rc = 124 ]; then
    lost=$(( $(cat $out.progress 2>/dev/null || echo $start) + 6 )); echo "segment $s TIMEOUT, skipping to frame $lost"
  fi
  [ -z "$lost" ] && break
  start=$lost; seg=$((seg + 1)); echo "segment $seg from frame $start"
done
echo VIDEO_DONE $v
