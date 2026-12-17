#!/bin/bash
# Starts a display session inside the container and keeps it up.
#   session.sh x11      -> Xvfb :99 + openbox
#   session.sh wayland  -> Xvfb :99 + weston (x11 backend, pixman, kiosk shell, 1400x900) as a real Wayland compositor
# Writes /tmp/session.env for run-probe.sh.
MODE="$1"; SHELLKIND="${2:-kiosk}"
export XDG_RUNTIME_DIR=/tmp/xdg; mkdir -p $XDG_RUNTIME_DIR; chmod 700 $XDG_RUNTIME_DIR
export HOME=/tmp/home
Xvfb :99 -screen 0 1920x1080x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
for _ in $(seq 1 50); do DISPLAY=:99 xdpyinfo >/dev/null 2>&1 && break; sleep 0.1; done
export DISPLAY=:99
eval "$(dbus-launch --sh-syntax)"
/usr/libexec/at-spi-bus-launcher --launch-immediately >/tmp/atspi.log 2>&1 &
{ echo "export XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR HOME=$HOME DBUS_SESSION_BUS_ADDRESS='$DBUS_SESSION_BUS_ADDRESS'"; } > /tmp/session.env
if [ "$MODE" = x11 ]; then
  openbox >/tmp/openbox.log 2>&1 &
  for _ in $(seq 1 50); do xprop -root _NET_SUPPORTING_WM_CHECK 2>/dev/null | grep -q 'window id' && break; sleep 0.1; done
  xdotool mousemove 0 0
  echo "export DISPLAY=:99 PROBE_MODE=x11" >> /tmp/session.env
else
  weston --backend=x11 --renderer=pixman --width=1400 --height=900 --shell=$SHELLKIND --socket=wl-probe --no-config --idle-time=0 >/tmp/weston.log 2>&1 &
  for _ in $(seq 1 100); do [ -S $XDG_RUNTIME_DIR/wl-probe ] && break; sleep 0.1; done
  sleep 1
  XID=$(xdotool search --onlyvisible --name . 2>/dev/null | head -1)
  [ -z "$XID" ] && XID=$(xwininfo -root -tree | awk '/1400x900/{print $1; exit}')
  xwininfo -id $XID > /tmp/weston-xwininfo.txt 2>&1
  WX=$(awk '/Absolute upper-left X/{print $4}' /tmp/weston-xwininfo.txt); WY=$(awk '/Absolute upper-left Y/{print $4}' /tmp/weston-xwininfo.txt)
  xdotool windowfocus $XID
  xdotool mousemove 1900 1070
  echo "export PROBE_WESTON_XID=$XID PROBE_WESTON_X=$WX PROBE_WESTON_Y=$WY" >> /tmp/session.env
  # DISPLAY is kept only for the helper tools (import, xdotool); Electron gets it removed in run-probe.sh
  echo "export WAYLAND_DISPLAY=wl-probe PROBE_X_DISPLAY=:99 PROBE_MODE=wayland" >> /tmp/session.env
fi
echo session-ready $MODE
tail -f /dev/null
