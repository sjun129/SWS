#!/bin/bash
# Separate SLAM environment under ~/slam (never touches ~/vps/.venv, no apt):
# in3d (viewer, needs imgui) is skipped: headless runs only.
# micromamba env with CUDA 12.4 toolkit + gcc 12 (CUDA 12.4 rejects the system gcc 13.3), torch 2.5.1+cu124, MASt3R-SLAM.
# cd ~/slam && nohup bash install.sh > install.log 2>&1 < /dev/null &
set -ex
cd ~/slam
export MAMBA_ROOT_PREFIX=~/slam/mamba
[ -x bin/micromamba ] || curl -Ls https://micro.mamba.pm/api/micromamba/linux-64/latest | tar -xvj bin/micromamba
[ -d env ] || ./bin/micromamba create -y -p ~/slam/env -c conda-forge -c nvidia/label/cuda-12.4.1 \
    python=3.11 cuda-toolkit=12.4 gxx_linux-64=12 gcc_linux-64=12 ninja eigen
eval "$(./bin/micromamba shell hook -s bash)"; micromamba activate ~/slam/env
export CUDA_HOME=~/slam/env TORCH_CUDA_ARCH_LIST=8.6 MAX_JOBS=6
export CC=$(ls ~/slam/env/bin/x86_64-conda-linux-gnu-gcc) CXX=$(ls ~/slam/env/bin/x86_64-conda-linux-gnu-g++)
nvcc --version; $CXX --version | head -1
python -c "import torch" 2>/dev/null || pip install torch==2.5.1 torchvision==0.20.1 --index-url https://download.pytorch.org/whl/cu124
[ -d MASt3R-SLAM ] || git clone --recursive https://github.com/rmurai0610/MASt3R-SLAM.git
cd MASt3R-SLAM
pip install --no-build-isolation -e thirdparty/mast3r
pip install --no-build-isolation -e .
# opencv-python (GUI build) needs the system libGL; headless build instead (no apt)
pip uninstall -y opencv-python; pip install "numpy==1.26.4" "opencv-python-headless==4.10.0.84"
mkdir -p checkpoints
for f in MASt3R_ViTLarge_BaseDecoder_512_catmlpdpt_metric.pth MASt3R_ViTLarge_BaseDecoder_512_catmlpdpt_metric_retrieval_trainingfree.pth MASt3R_ViTLarge_BaseDecoder_512_catmlpdpt_metric_retrieval_codebook.pkl; do
  [ -s checkpoints/$f ] || wget -q https://download.europe.naverlabs.com/ComputerVision/MASt3R/$f -P checkpoints/
done
python -c "import torch, mast3r_slam, lietorch; print('OK', torch.__version__, torch.cuda.is_available())"
echo INSTALL_DONE
