#!/bin/bash
# Steps 3-5 unattended: cd ~/vps/data/seomyeon2 && nohup bash scripts/run_all.sh > run_all.log 2>&1 < /dev/null &
set -e
cd ~/vps/data/seomyeon2
PY=~/vps/.venv/bin/python
export PYTHONPATH=~/vps/data/seomyeon2/scripts:~/vps/Hierarchical-Localization
echo "== features $(date)"; $PY scripts/features.py
echo "== match $(date)";    $PY scripts/match.py
echo "== sfm $(date)";      $PY scripts/sfm.py map seg0 seg1 seg2 ref
echo "== done $(date)"
