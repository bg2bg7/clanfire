#!/usr/bin/env bash
set -euo pipefail

# Builds libSDL3.so locally into ./vendor/sdl3-install/lib for Linux distros
# that do not yet package SDL3 (e.g., Ubuntu 24.04).
# Usage: ./scripts/build-sdl3.sh [SDL3_TAG]

SDL_TAG="${1:-release-3.4.22}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_ROOT="${ROOT_DIR}/vendor/sdl3-src"
BUILD_DIR="${ROOT_DIR}/vendor/sdl3-build"
INSTALL_DIR="${ROOT_DIR}/vendor/sdl3-install"

mkdir -p "${ROOT_DIR}/vendor"

if [ ! -d "${BUILD_ROOT}" ]; then
  echo "Cloning SDL3 (${SDL_TAG})..."
  git clone --depth 1 --branch "${SDL_TAG}" https://github.com/libsdl-org/SDL.git "${BUILD_ROOT}"
fi

echo "Configuring SDL3..."
cmake -S "${BUILD_ROOT}" -B "${BUILD_DIR}" \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_INSTALL_PREFIX="${INSTALL_DIR}" \
  -DSDL_SHARED=ON \
  -DSDL_STATIC=OFF \
  -DSDL_TESTS=OFF \
  -DSDL_EXAMPLES=OFF

echo "Building SDL3..."
cmake --build "${BUILD_DIR}" --parallel "$(nproc)"
cmake --install "${BUILD_DIR}"

echo ""
echo "SDL3 installed to: ${INSTALL_DIR}"
echo "Run the game with:"
echo "  SDL3_LIB_PATH=${INSTALL_DIR}/lib/libSDL3.so bun run start"
