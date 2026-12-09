"""Parse every indexed past GTP (xlsx/xls/docx always; pdf when asked) into the local cache. Read-only on the server."""
from __future__ import annotations

import sys
from concurrent.futures import ThreadPoolExecutor

from .pastdocs import load_index
from .pastgtp import parse_file


def main(kinds=("GTP",), exts=(".xlsx", ".xls", ".docx"), only_paths: set[str] | None = None) -> None:
    ix = [d for d in load_index() if d["kind"] in kinds and d["ext"] in exts]
    if only_paths is not None:
        ix = [d for d in ix if d["path"] in only_paths]
    done = 0
    with ThreadPoolExecutor(8) as ex:
        for _ in ex.map(lambda d: parse_file(d["path"]), ix):
            done += 1
            if done % 200 == 0:
                print(done, "/", len(ix), flush=True)
    print("parsed", len(ix))


if __name__ == "__main__":
    exts = tuple(sys.argv[1:]) or (".xlsx", ".xls", ".docx")
    main(exts=exts)
