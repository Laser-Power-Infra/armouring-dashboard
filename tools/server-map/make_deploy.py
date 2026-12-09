r"""
Assemble the deploy package for 192.168.1.242 in <LPI_Document_Map>\deploy\ (code + editable rules + README; no data).

  python -I make_deploy.py "<LPI_Document_Map>"

Layout on the server (copy the whole LPI_Document_Map folder, e.g. to D:\LPI_Document_Map):
  LPI_Document_Map\lpi_document_map.sqlite       the index (built here or by refresh on the server)
  LPI_Document_Map\summary.csv
  LPI_Document_Map\refs\*.json                   reference keys (document numbers)
  LPI_Document_Map\service_data\                 the service's own output: generated formats, bid packs, status.json
  LPI_Document_Map\deploy\server-map\            this code; config\ holds the editable rule files
  LPI_Document_Map\deploy\costing\               copy of the cost engine (if present in the repo) for 06_Commercial
"""
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_TOOLS = os.path.dirname(HERE)
CODE = ["serve.py", "build_index.py", "refresh.py", "extract_validation.py", "fetch_refs.ts", "make_deploy.py"]


def main(out_root):
    dep = os.path.join(out_root, "deploy")
    sm = os.path.join(dep, "server-map")
    if os.path.isdir(sm):
        shutil.rmtree(sm)
    os.makedirs(sm)
    for f in CODE:
        shutil.copy2(os.path.join(HERE, f), sm)
    shutil.copytree(os.path.join(HERE, "lpimap"), os.path.join(sm, "lpimap"), ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copytree(os.path.join(HERE, "config"), os.path.join(sm, "config"))
    shutil.copytree(os.path.join(HERE, "tests"), os.path.join(sm, "tests"), ignore=shutil.ignore_patterns("__pycache__"))
    cfg_p = os.path.join(sm, "config", "service_config.json")
    with open(cfg_p, encoding="utf-8") as f:
        cfg = json.load(f)
    # config\ -> server-map -> deploy -> LPI_Document_Map
    cfg.update({"db": "../../../lpi_document_map.sqlite", "data_dir": "../../../service_data",
                "tech_master_dir": "../../../../LPI_Tech_Master", "costing_dir": "../../costing"})
    with open(cfg_p, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)
    cost_src = os.path.join(REPO_TOOLS, "costing")
    cost_dst = os.path.join(dep, "costing")
    if os.path.isdir(cost_src):  # read-only copy of the costing agent's engine (owned by tools/costing, not edited here)
        if os.path.isdir(cost_dst):
            shutil.rmtree(cost_dst)
        os.makedirs(cost_dst)
        for f in os.listdir(cost_src):
            if f.endswith(".py"):
                shutil.copy2(os.path.join(cost_src, f), cost_dst)
        if os.path.isdir(os.path.join(cost_src, "inputs")):
            shutil.copytree(os.path.join(cost_src, "inputs"), os.path.join(cost_dst, "inputs"))
    for f in ("README.txt", "run_service.bat", "refresh.bat", "install_on_server.ps1"):
        shutil.copy2(os.path.join(HERE, "deploy_files", f), dep)
    print("deploy package:", dep)


if __name__ == "__main__":
    main(sys.argv[1])
