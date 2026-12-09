"""DEV ONLY (needs openpyxl): extract Touhid Alam's costing workbooks (Sheet1 + AUTO CALCULATION SHEET) to JSON for the
validation and the comparative. The workbooks are downloaded read-only by drive_fetch_many.ts.
    python analysis/extract_touhid.py <dir with <fileId>.xlsx and _meta.json> <out.json>"""
import openpyxl, glob, json, os, datetime, re, sys
from openpyxl.utils import column_index_from_string as C, get_column_letter as L
SRC, OUT = sys.argv[1], sys.argv[2]
meta=json.load(open(os.path.join(SRC,'_meta.json')))
def iso(v): return v.date().isoformat() if isinstance(v,datetime.datetime) else v
out=[]
for p in sorted(glob.glob(os.path.join(SRC,'*.xlsx'))):
    fid=os.path.basename(p)[:-5]
    wf=openpyxl.load_workbook(p); wv=openpyxl.load_workbook(p, data_only=True)
    s1=wv['Sheet1']; h=[c.value for c in s1[1]]
    hi={}
    for i,x in enumerate(h):
        if x is not None and str(x).strip() not in hi: hi[str(x).strip()]=i
    acn=[n for n in wv.sheetnames if n.startswith('AUTO CALCULATION')]
    rec={'file_id':fid,'name':meta.get(fid,{}).get('name'),'modified':meta.get(fid,{}).get('modifiedTime'),'items':[]}
    s1rows=[[c.value for c in row] for row in s1.iter_rows(min_row=2)]
    for i,r in enumerate(s1rows):
        if not r[2]: continue
        def g(k):
            j=hi.get(k); return r[j] if j is not None and j<len(r) else None
        heads=[]
        for j in range(5, hi['Drum Cost Per KM'], 4):
            nm=h[j]; rm=r[j]; rate=r[j+1]; wt=r[j+2]; cost=r[j+3]
            if rm or (wt not in (None,0)): heads.append({'head':str(nm).strip(),'rm':rm,'rate':rate,'kg':wt,'cost':cost})
        it={'row':i+2,'docket':r[0],'base_date':iso(r[1]),'item_code':r[2],'item_name':r[3],'drum_type':r[4],'heads':heads,
            'drum_per_km':g('Drum Cost Per KM'),'total_rm':g('Total RM Cost'),'firm_pct':g('FIRM %'),'mfg_pct':g('MFG%'),'prof_pct':g('PROF%'),
            'first_exw':g('1st EX-Works'),'intt_pct':g('Intt %'),'insp_pct':g('insp%'),'ttr_pct':g('TTR CHARGES%'),'exw':g('EX-Works Per KM'),
            'freight':g('Freight Per KM'),'gst_pct':g('GST %'),'price_gst':g('Price Including GST & Freight Per KM'),'qty':g('QTY'),'unit':g('Unit'),
            'party_len':g('PARTY LENGTH (IF STANDER LENGTH NOT MATCH WITH PAR') or g('Party Standard Length(MTR)'),'drum_code':g('DRUM CODE'),'drum_size':g('DRUM SIZE (FxbXtx Ft)')}
        rec['items'].append(it)
    # AUTO CALC
    if acn:
        a=wv[acn[0]]; af=wf[acn[0]]
        labels={}; 
        for c in range(C('N'), C('CF')+1):
            lab=a.cell(2,c).value; rate=a.cell(3,c).value; ftxt=af.cell(3,c).value
            if lab: labels[c]=(str(lab).strip(), rate, 'typed' if not (isinstance(ftxt,str) and ftxt.startswith('=')) else 'lookup')
        rec['ac_rates']={L(c):{'rm':v[0],'rate':v[1],'how':v[2]} for c,v in labels.items()}
        rows=[]
        for r in range(4, a.max_row+1):
            code=a.cell(r,3).value
            if not code: continue
            ref=af.cell(r,3).value
            m=re.match(r"=Sheet1!C(\d+)", str(ref) if ref else '')
            # keyed by column: the same RM label appears under several heads (e.g. PVC Type ST-2 under inner and outer sheath)
            # the rate row is the one this row's CL formula multiplies by (=SUMPRODUCT($N$3:$CF$3,…); a second block can use row 7)
            mrr=re.search(r"\$N\$(\d+)", str(af.cell(r,C('CL')).value or ''))
            rr=int(mrr.group(1)) if mrr else 3
            wts=[{'col':L(c),'rm':labels[c][0],'group':str(a.cell(1,c).value or '').strip() or None,'kg':a.cell(r,c).value,'rate':a.cell(rr,c).value,'rate_row':rr,
                  'rate_how':'typed' if not (isinstance(af.cell(rr,c).value,str) and str(af.cell(rr,c).value).startswith('=')) else 'lookup'}
                 for c in labels if isinstance(a.cell(r,c).value,(int,float)) and a.cell(r,c).value]
            row_base=a.cell(r,2).value
            vals={k:a.cell(r,C(k)).value for k in ['E','F','G','H','I','J','K','M','CK','CL','CM','CN','CO','CP','CQ','CR','CS','CT','CU','CV','CW','CX','CY']}
            ftx={k:af.cell(r,C(k)).value for k in ['E','G','CV','CT','CX','F']}
            rows.append({'ac_row':r,'base_date':iso(row_base),'rate_row':rr,'sheet1_row':int(m.group(1)) if m else None,'item_code':code,'weights':wts,'v':vals,'f':ftx})
        rec['ac_rows']=rows; rec['ac_sheet']=acn[0]
    out.append(rec)
json.dump(out,open(OUT,'w'),default=str,indent=0)
print(len(out), sum(len(r['items']) for r in out), sum(len(r.get('ac_rows',[])) for r in out))
