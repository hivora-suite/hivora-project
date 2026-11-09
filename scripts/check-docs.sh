#!/bin/sh
# Fails when a documentation file exceeds its size limit.
status=0
check() {  # limit file...
  limit=$1; shift
  for file; do
    size=$(wc -c < "$file")
    if [ "$size" -gt "$limit" ]; then
      echo "$file: $size bytes, limit $limit" >&2
      status=1
    fi
  done
}
check 1536 docs/STATE.md
check 5120 docs/*.md
exit $status
