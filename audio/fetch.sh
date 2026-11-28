#!/bin/bash
# fetch.sh: download every "name file" line of urls.txt not yet in raw/
cd "$(dirname "$0")"; mkdir -p raw
B=https://d8j0ntlcm91z4.cloudfront.net/user_3L5ba31zFcnITnl6pYpa6g0lIJg
while read n f; do [ -s raw/$n.mp3 ] || curl -s -o raw/$n.mp3 $B/$f.mp3; done < urls.txt
ls raw | wc -l
