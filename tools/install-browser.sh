#!/bin/sh
# install-browser.sh chromium|firefox|webkit : Playwright's browser and the Ubuntu packages it needs, for CI.
# The download sometimes hangs without an end, so each attempt has five minutes.
for attempt in 1 2 3; do
  if timeout --kill-after=10 300 npx playwright install --with-deps "$1"; then exit 0; fi
  echo "Attempt $attempt did not finish."
  sudo pkill apt-get || true; sudo pkill dpkg || true   # an unfinished installation would hold the lock
  sudo dpkg --configure -a || true
done
exit 1
