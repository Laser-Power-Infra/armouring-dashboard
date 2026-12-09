LPI DOCUMENT MAP - LASER POWER AND INFRA (office network only)
=================================================================

What it is
----------
An index of the LPI documents on \\fileserver (192.168.1.242), mapped to the business:
Company -> party / utility -> tender -> enquiry -> quotation -> sales contract -> MC -> production order ->
inspection offer -> DI -> invoice / LR / FO, and the supplies side (vendor PO -> GRN -> supplier), plus the
17 business stages, cost centres and company buckets. On top of it: the tender kit (statutory / financial /
technical / experience documents), tender format autofill, and a ready bid pack per tender.

Data stays on the office network: the index, the rules and everything the service generates live in this
LPI_Document_Map folder on 192.168.1.242. Nothing is uploaded to any cloud service, database or external API.
Personal documents, credential files and other group companies' documents (UIC / GMD / Dailmer / Ceebuild)
are NOT in the index.

Folder layout
-------------
  LPI_Document_Map\lpi_document_map.sqlite   the index (tables files, links, keys, stages, kit, formats, tenders)
  LPI_Document_Map\summary.csv               counts per level / key type / stage / doc type / share, exclusions
  LPI_Document_Map\refs\*.json               reference keys (ERP document numbers; no file data)
  LPI_Document_Map\service_data\             created by the service: generated formats, bid packs, status.json
  LPI_Document_Map\deploy\server-map\        the code (Python 3.8+ standard library only - nothing to pip install)
  LPI_Document_Map\deploy\server-map\config\ EDITABLE RULES (see below)
  LPI_Document_Map\deploy\costing\           cost engine copy used for the 06_Commercial section (if present)

Install on 192.168.1.242 (IT, once)
-----------------------------------
1. Install Python 3.8 or newer for all users (python.org installer, tick "Add to PATH"). No other packages.
2. Copy the whole LPI_Document_Map folder to the server, e.g. D:\LPI_Document_Map.
   (Optional, for /tech pages: copy LPI_Tech_Master next to it, i.e. D:\LPI_Tech_Master.)
3. Create (or pick) a Windows account that can READ \\fileserver (read-only is enough; it never writes there).
4. Elevated PowerShell:
       cd D:\LPI_Document_Map\deploy
       powershell -ExecutionPolicy Bypass -File .\install_on_server.ps1 -ScanFolder "D:\server_242"
   It asks for the account, registers two scheduled tasks and opens port 8742 for 192.168.1.0/24 only:
     "LPI Document Map"          starts the service at boot (restarts it if it stops)
     "LPI Document Map refresh"  rebuilds the index every Sunday 02:00
5. Check from an office PC:  http://192.168.1.242:8742/health  ->  {"status": "ok", "files": ...}
   Manual start / stop: Task Scheduler -> "LPI Document Map" -> Run / End. Log: deploy\service.log

Security
--------
- Index opened read-only (sqlite mode=ro). GET only, except ONE form post: the tender review status
  (Prepared / Reviewed / Submitted, with the reviewer's typed name), written to service_data\status.json.
- Clients outside allow_networks (service_config.json: 192.168.1.0/24 and 127.0.0.1) get 403.
- No directory listing; URLs never map to disk paths (requests with "..", "\" or encoded variants are refused);
  every value shown is HTML-escaped; cross-site form posts are refused.
- Originals on \\fileserver are only READ (to fill formats / build bid packs). Filled formats and bid-pack zips
  are generated into service_data\generated\ - originals are never changed.
- AI step for autofill is OFF (ai_enabled = false). When off, no network call is made. If it is ever switched on,
  only the format's own text and company_profile.json fields may be sent - never server documents or personal data.

Pages
-----
  /                         search (document no., party, file name)
  /chain/<number>           every document linked to that number AND to every number in its chain (up and down),
                            grouped by business stage in process order (0 Tender ... 16 Payment), newest first
  /party/<name>             a party's numbers and documents by stage
  /stages                   documents per stage / cost centre / company bucket -> /stage/<id> -> party -> order
  /tenders                  upcoming tenders (due date, days left, review status, missing count); ?show=all
  /tender/<ref or TM no.>   tender summary, review status form, its documents
  /tender/<ref>/forms       formats found for the tender (own folders + standard library) with Fill / fill report
  /tender/<ref>/pack        the bid pack page: checklist banner (ready / check / missing), forms, annexures,
                            06 Commercial; "Download bid pack" -> zip (00_Checklist, 01_Forms, 02_Statutory,
                            03_Financial, 04_Technical, 05_Experience, 06_Commercial)
  /kit                      the tender kit library by category with validity (latest on top, history below)
  /tech/<utility>/<item>    GTP / CSD / drum drawing rows from LPI_Tech_Master (draft - review by techsupport)
  /health                   JSON status

Editable rules (deploy\server-map\config) - change, then run refresh (or just reload the page for kit/format rules)
------------------------------------------------------------------------------------------------------------------
  stage_rules.json        which business stage / cost centre each document belongs to (ordered rules)
  tender_kit_rules.json   tender kit categories (statutory / financial / technical / experience), validity, required
  format_rules.json       which files are tender formats, their types, and how blanks are filled
  company_profile.json    company facts for autofill - EMPTY placeholders to be filled by Puja / IT (company facts only,
                          no personal data, no bank account number). Company name is fixed: "Laser Power & Infra Limited".
  service_config.json     port, allowed networks, paths, ai_enabled (false)
stage / kit / format rules are applied when the index is built (refresh); kit selection, validity and autofill
are evaluated live by the service.

Refreshing the index
--------------------
The index is built from the scan files (all_files.csv, Content Scan\*.csv, Validation Sheets - FINAL\*.xlsx).
After a new scan:  deploy\refresh.bat "<folder with all_files.csv and Content Scan\>"
(the scheduled task does this weekly). It builds into a temporary file and swaps it in when finished; the
service picks the new index up on its next request. Reference keys (document numbers) are refreshed on Puja's PC:
  cd D:\projects\armouring-dashboard
  npx tsx --env-file=.env.local tools/server-map/fetch_refs.ts "<LPI_Document_Map>\refs"
and the refs folder copied to the server. The ERP item list (SALES ENQUIRY ITEM LIST ERP 11) is used when it is
in refs (sheet shared with the service account, or a CSV export saved as refs\item_list.csv).

Still manual
------------
Portal upload, digital signature (DSC), EMD payment, every value marked "to fill" or "check", and the review
of the cost engine output (06_Commercial, review by Touhid Alam).
