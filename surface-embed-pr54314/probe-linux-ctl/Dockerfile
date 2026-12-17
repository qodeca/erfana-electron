# Surface Embed probe image: Erfana's e2e Linux image + Wayland, screenshots, AT-SPI tools.
FROM erfana-e2e-linux:0bd2413e
RUN apt-get update && apt-get install -y --no-install-recommends \
      weston xwayland imagemagick x11-apps unzip procps \
      at-spi2-core python3-pyatspi gir1.2-atspi-2.0 python3-gi \
      libgl1-mesa-dri libegl1 libgles2 libwayland-client0 libwayland-egl1 libwayland-cursor0 \
      mesa-utils wtype ibus xdotool openbox x11-utils dbus-x11 file \
    && rm -rf /var/lib/apt/lists/*
