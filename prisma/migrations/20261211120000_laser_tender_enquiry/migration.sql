-- Laser-tender (LASERPOWER ENQUIRY) schema, exactly as its database has it on 11-Dec-26 (pg_dump --schema-only of
-- 192.168.1.190/quotation-backup), minus its "User" table and "Role" type: only this app's users prevail.
-- docs/order-chain-merge-base.md. Additive only: no existing table is touched.

-- The functions below name app_setting and the sequences, made further down (as pg_dump does).
SET check_function_bodies = false;

-- costing_status; Type: TYPE; Schema: public; Owner: -
CREATE TYPE costing_status AS ENUM (
    'DRAFT',
    'UNDER_REVIEW',
    'CHANGES_REQUESTED',
    'APPROVED',
    'SUPERSEDED'
);

-- next_docket_no(); Type: FUNCTION; Schema: public; Owner: -
CREATE FUNCTION next_docket_no() RETURNS text
    LANGUAGE sql
    AS $$
  SELECT (SELECT value FROM app_setting WHERE key='docket_prefix') || nextval('docket_counter')::text
      || (SELECT value FROM app_setting WHERE key='docket_suffix') $$;

-- next_pending_docket_no(); Type: FUNCTION; Schema: public; Owner: -
CREATE FUNCTION next_pending_docket_no() RETURNS text
    LANGUAGE sql
    AS $$ SELECT 'PENDING-' || nextval('pending_docket_counter')::text $$;

-- CostingScanRun; Type: TABLE; Schema: public; Owner: -
CREATE TABLE "CostingScanRun" (
    id text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "startedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "finishedAt" timestamp(3) without time zone,
    "durationMs" integer,
    total integer DEFAULT 0 NOT NULL,
    scanned integer DEFAULT 0 NOT NULL,
    matched integer DEFAULT 0 NOT NULL,
    "notFound" integer DEFAULT 0 NOT NULL,
    failed integer DEFAULT 0 NOT NULL,
    remaining integer DEFAULT 0 NOT NULL,
    status text DEFAULT 'running'::text NOT NULL,
    error text,
    "appsheetCount" integer DEFAULT 0 NOT NULL,
    "networkCount" integer DEFAULT 0 NOT NULL,
    "noAttachment" integer DEFAULT 0 NOT NULL,
    "parsedCount" integer DEFAULT 0 NOT NULL,
    source text DEFAULT 'scan'::text NOT NULL,
    "queueFailed" integer DEFAULT 0 NOT NULL,
    "queuePublished" integer DEFAULT 0 NOT NULL,
    "queueSkippedNoUrl" integer DEFAULT 0 NOT NULL,
    "queueSkippedParsed" integer DEFAULT 0 NOT NULL
);

-- SalesContract; Type: TABLE; Schema: public; Owner: -
CREATE TABLE "SalesContract" (
    id text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "quotationNumber" text NOT NULL,
    "contractNumber" text,
    "contractDate" text,
    "customerName" text,
    "partyOrderNo" text,
    "partyOrderDate" text,
    "itemCode" text NOT NULL,
    "itemName" text,
    "priceBasis" text,
    "deliveryDate" text,
    "contractQty" text,
    "netContractQty" text,
    rate text,
    "mfgClrnQty" text,
    "balanceContractQty" text,
    "pendingOfferAgainstMC" text,
    "pendingDIAgainstInspection" text,
    "pendingDIAgainstContract" text,
    "balanceDispatchQty" text,
    "cancelledQty" text,
    "invoiceQty" text,
    "percentBalContractQty" text,
    "itemScheduleName" text,
    "ourStaffName" text,
    "accountClass" text,
    "basicValue" text,
    "closedFlag" text
);

-- SmartsheetTender; Type: TABLE; Schema: public; Owner: -
CREATE TABLE "SmartsheetTender" (
    id text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "enquiryDate" text,
    "partyName" text,
    "docketNumber" text,
    utility text,
    "quotationNumber" text,
    "quotationDate" text,
    "accountHolder" text,
    "allocatedTo" text,
    status text,
    "reverseAuctionApplicable" text,
    "cvaValue" text,
    "tenderPurchase" text,
    "attachmentUrl" text,
    "proposedErpItemName" text,
    "proposedQty" text,
    "priceBasis" text,
    "aluminiumPrice" double precision,
    "aluminiumAlloyPrice" double precision,
    "copperTapePrice" double precision,
    "extrudedSemiconductivePrice" double precision,
    "htXlpePrice" double precision,
    "pvcTypeSt2Price" double precision,
    "galvanisedSteelFlatStripPrice" double precision,
    "fillerPrice" double precision,
    "contractNo" text,
    "lastSyncedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "contactNo" text,
    "emailId" text,
    "emailSubjectLine" text,
    "LostStillScope" text,
    "costingScanAttemptedAt" timestamp(3) without time zone
);

-- SupplyHistory; Type: TABLE; Schema: public; Owner: -
CREATE TABLE "SupplyHistory" (
    id text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    fy text,
    "saleBillNumber" text,
    "saleBillDate" text,
    "partyName" text,
    "itemCode" text,
    "itemName" text,
    "lrNo" text,
    "truckNo" text,
    "partyRefNo" text,
    "partyRefDate" text,
    "contractVrNo" text,
    rate double precision,
    "invoiceQty" double precision,
    "invoiceAmt" double precision,
    "lastSyncedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "documentUrls" text,
    "attachmentUrl" text,
    "docketNo" text,
    "quotationNo" text,
    utility text,
    "contactNo" text,
    email text,
    "itemSchedule" text,
    "certificateFileName" text,
    "certificateUrl" text,
    "certificateSentDate" timestamp(3) without time zone
);

-- _CertSupplyHistory; Type: TABLE; Schema: public; Owner: -
CREATE TABLE "_CertSupplyHistory" (
    "A" text NOT NULL,
    "B" text NOT NULL
);

-- app_setting; Type: TABLE; Schema: public; Owner: -
CREATE TABLE app_setting (
    key text NOT NULL,
    value text NOT NULL
);

-- attachment; Type: TABLE; Schema: public; Owner: -
CREATE TABLE attachment (
    id bigint NOT NULL,
    docket_no text NOT NULL,
    item_id bigint,
    kind text,
    filename text NOT NULL,
    storage_path text NOT NULL,
    sha256 text,
    bytes bigint,
    source text DEFAULT 'upload'::text NOT NULL,
    smartsheet_attachment_id bigint,
    uploaded_by text,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL
);

-- attachment_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE attachment_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- attachment_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE attachment_id_seq OWNED BY attachment.id;

-- audit_log; Type: TABLE; Schema: public; Owner: -
CREATE TABLE audit_log (
    id bigint NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    actor text,
    action text NOT NULL,
    table_name text NOT NULL,
    pk text NOT NULL,
    changes jsonb NOT NULL
);

-- audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE audit_log_id_seq OWNED BY audit_log.id;

-- car; Type: TABLE; Schema: public; Owner: -
CREATE TABLE car (
    car_number text NOT NULL,
    row_no integer NOT NULL,
    make_model text,
    reg_date text,
    mfg_date text,
    owner text,
    engine_no text,
    chassis_no text,
    location text,
    used_by text,
    state_location text,
    purchase_date text,
    vendor text,
    insurer text,
    policy_no text,
    insurance_expiry text,
    road_tax_upto text,
    puc text,
    remarks text,
    vehicle_status text,
    all_docs_available text
);

-- costing_review; Type: TABLE; Schema: public; Owner: -
CREATE TABLE costing_review (
    id bigint NOT NULL,
    run_id bigint NOT NULL,
    author text NOT NULL,
    comment text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

-- costing_review_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE costing_review_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- costing_review_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE costing_review_id_seq OWNED BY costing_review.id;

-- costing_run; Type: TABLE; Schema: public; Owner: -
CREATE TABLE costing_run (
    id bigint NOT NULL,
    docket_no text NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    status costing_status DEFAULT 'DRAFT'::costing_status NOT NULL,
    rm_rate_policy text DEFAULT 'FIRM'::text NOT NULL,
    rm_base_date date,
    excel_file_id text,
    excel_file_name text,
    touhid_remarks text,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

-- costing_run_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE costing_run_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- costing_run_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE costing_run_id_seq OWNED BY costing_run.id;

-- docket_counter; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE docket_counter
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- drum_master; Type: TABLE; Schema: public; Owner: -
CREATE TABLE drum_master (
    drum_code text NOT NULL,
    description text,
    flange_dia_inch numeric,
    length_m numeric,
    cost_col_n numeric,
    cost_col_d numeric,
    drum_bom_id text,
    source_ref text
);

-- drums_per_truck; Type: TABLE; Schema: public; Owner: -
CREATE TABLE drums_per_truck (
    drum_code text NOT NULL,
    vehicle_type text NOT NULL,
    max_drums integer NOT NULL
);

-- enquiry; Type: TABLE; Schema: public; Owner: -
CREATE TABLE enquiry (
    column1 text,
    docket_no text NOT NULL,
    enquiry_status text,
    created_by text,
    entry_datetime timestamp with time zone,
    enquiry_date date,
    difference_in_days integer,
    party_name text,
    enquiry_from_email text,
    email_subject text,
    reference_no text,
    account_holder text,
    enquiries_since_2018 text,
    orders_since_2018 text,
    matching_docket_no text,
    party_business_activity_type text,
    enquiry_type text,
    enquiry_category text,
    accept_regret_transfer text,
    reason_regret_transfer text,
    due_date date,
    project_name text,
    utility text,
    enquiry_tender_no text,
    att_specifications text,
    att_gtp_format text,
    att_title_block text,
    gtp_requirement text,
    csd_requirement text,
    dd_requirement text,
    sample_required text,
    type_test_requirement text,
    interest_pct numeric,
    inspection_commission text,
    erp_inquiry_voucher_no text,
    erp_inquiry_voucher_date date,
    qtn_submitted_for_verification text,
    qtn_verified_by_d_roy text,
    order_expectation text,
    last_updated_comment text,
    final_csd_attachment text,
    csd_attachment_process text,
    final_dd_attachment text,
    dd_attachment_process text,
    final_bom_attachment text,
    bom_attachment_process text,
    quotation_no text,
    quotation_date date,
    modified_by text,
    acc_holder_contact_list text,
    modified_at timestamp with time zone,
    duplicate_no text,
    marketing_team_job_count text,
    total_jobs text,
    tender_docket_no_mkt text,
    corrigendum_issued_date date,
    corrigendum_attached text,
    corrigendum_reviewed_by_acc_holder text,
    enquiry_contact_person text,
    terms_conditions text,
    terms_conditions_1 text,
    enquiry_contact_no text,
    forwarded_to_uic boolean,
    allocated_to text,
    lost_still_scope text,
    contract_no text,
    reverse_auction boolean,
    cva_value numeric,
    price_basis text,
    status_note text,
    rm_rate_al numeric,
    rm_rate_cu numeric,
    master text DEFAULT 'smartsheet'::text NOT NULL,
    mirrored_at timestamp with time zone,
    smartsheet_row_id bigint,
    source_sheet_id bigint,
    legacy jsonb DEFAULT '{}'::jsonb NOT NULL,
    row_version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text,
    deleted_at timestamp with time zone,
    field_source jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT enquiry_lost_still_scope_check CHECK ((lost_still_scope = ANY (ARRAY['LOST'::text, 'STILL_SCOPE'::text]))),
    CONSTRAINT enquiry_master_check CHECK ((master = ANY (ARRAY['smartsheet'::text, 'dashboard'::text])))
);

-- enquiry_item; Type: TABLE; Schema: public; Owner: -
CREATE TABLE enquiry_item (
    id bigint NOT NULL,
    docket_no text NOT NULL,
    primary_column text,
    party_item_name text,
    utility text,
    state text,
    country text,
    instruction_of_account_holder text,
    remark_by_account_holder text,
    ah_update_ts_attached text,
    ah_update_gtp_attached text,
    propose_old_quotation_no text,
    conductor text,
    armouring text,
    voltage_grade text,
    item_schedule text,
    std_length text,
    party_length text,
    spec_master_available text,
    propose_erp_item text,
    remarks_of_proposer text,
    all_technical_job_completed text,
    comment_of_md_no_erp_code text,
    duplicate_item text,
    duplicate_item_2 text,
    enquiry_status text,
    special_rate_requirement text,
    special_value_addition_pct numeric,
    special_rate_approval_dvg text,
    qty numeric,
    unit text,
    freight numeric,
    truck_type text,
    gst_pct numeric,
    firm_pct numeric,
    mfg_pct numeric,
    prof_pct numeric,
    intt_pct numeric,
    insp_pct numeric,
    ttr_charges_pct numeric,
    remarks_extra_consumption text,
    freight_reviewed_by_logistic text,
    destination_pin_code text,
    actual_lg_pct numeric,
    actual_non_chain_bom_id text,
    quotation_no text,
    akshat_approval_bom_lg boolean,
    base_date date,
    created_by text,
    created_at_src timestamp with time zone,
    master text DEFAULT 'smartsheet'::text NOT NULL,
    mirrored_at timestamp with time zone,
    item_list text DEFAULT 'ERP 11'::text NOT NULL,
    smartsheet_row_id bigint,
    source_sheet_id bigint,
    legacy jsonb DEFAULT '{}'::jsonb NOT NULL,
    row_version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text,
    deleted_at timestamp with time zone,
    CONSTRAINT enquiry_item_master_check CHECK ((master = ANY (ARRAY['smartsheet'::text, 'dashboard'::text])))
);

-- enquiry_item_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE enquiry_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- enquiry_item_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE enquiry_item_id_seq OWNED BY enquiry_item.id;

-- enquiry_mail; Type: TABLE; Schema: public; Owner: -
CREATE TABLE enquiry_mail (
    thread_id text NOT NULL,
    kind text,
    matched_on text,
    mail_date timestamp without time zone,
    feed_updated timestamp without time zone,
    first_from text,
    first_from_email text,
    latest_from text,
    to_details text,
    cc_details text,
    subject text,
    company text,
    msg_count integer,
    attach_names text,
    attach_links text,
    body text,
    ocr_text text,
    status text NOT NULL,
    docket_no text,
    reason text,
    candidates jsonb DEFAULT '[]'::jsonb NOT NULL,
    extracted jsonb,
    extract_model text,
    input_tokens integer DEFAULT 0 NOT NULL,
    output_tokens integer DEFAULT 0 NOT NULL,
    cost_usd numeric DEFAULT 0 NOT NULL,
    extracted_at timestamp with time zone,
    first_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    decided_by text,
    CONSTRAINT enquiry_mail_status_check CHECK ((status = ANY (ARRAY['new'::text, 'created'::text, 'linked'::text, 'review'::text, 'ignored'::text, 'retired'::text])))
);

-- erp_snapshot; Type: TABLE; Schema: public; Owner: -
CREATE TABLE erp_snapshot (
    table_name text NOT NULL,
    row_no integer NOT NULL,
    data jsonb NOT NULL,
    synced_at timestamp(6) with time zone DEFAULT now() NOT NULL
);

-- freight_rate; Type: TABLE; Schema: public; Owner: -
CREATE TABLE freight_rate (
    id bigint NOT NULL,
    from_location text,
    to_location text,
    to_pin text,
    vehicle_type text,
    rate_per_trip numeric NOT NULL,
    rate_date date NOT NULL,
    abnormal boolean DEFAULT false NOT NULL,
    source_ref text
);

-- freight_rate_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE freight_rate_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- freight_rate_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE freight_rate_id_seq OWNED BY freight_rate.id;

-- item_costing; Type: TABLE; Schema: public; Owner: -
CREATE TABLE item_costing (
    id bigint NOT NULL,
    run_id bigint NOT NULL,
    item_id bigint,
    it_code text,
    erp_item text,
    qty numeric,
    unit text,
    bom_id text,
    bom_match_note text,
    rm_cost numeric,
    drum_cost numeric,
    freight numeric,
    ex_works numeric,
    price_ex_gst numeric,
    gst numeric,
    price_incl_gst numeric,
    inputs jsonb DEFAULT '{}'::jsonb NOT NULL,
    breakdown jsonb DEFAULT '{}'::jsonb NOT NULL
);

-- item_costing_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE item_costing_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- item_costing_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE item_costing_id_seq OWNED BY item_costing.id;

-- logistics_history; Type: TABLE; Schema: public; Owner: -
CREATE TABLE logistics_history (
    snapshot_date date NOT NULL,
    view text NOT NULL,
    row_no integer NOT NULL,
    data jsonb NOT NULL,
    saved_at timestamp(6) with time zone DEFAULT now() NOT NULL
);

-- non_chain_bom; Type: TABLE; Schema: public; Owner: -
CREATE TABLE non_chain_bom (
    bom_id text NOT NULL,
    erp_code text,
    rm_name text NOT NULL,
    consumption numeric NOT NULL,
    unit text
);

-- page_summary; Type: TABLE; Schema: public; Owner: -
CREATE TABLE page_summary (
    href text NOT NULL,
    text text NOT NULL,
    edited_by text,
    edited_at timestamp with time zone DEFAULT now() NOT NULL
);

-- pending_docket_counter; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE pending_docket_counter
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- performance_certificates; Type: TABLE; Schema: public; Owner: -
CREATE TABLE performance_certificates (
    id text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "certificateName" text,
    "certificateUrl" text,
    "itemSchedule" text,
    "partyName" text,
    "useNotUse" text,
    "utilityOrClient" text,
    "issueDate" timestamp(3) without time zone,
    "signingDate" timestamp(3) without time zone,
    "utilityNames" text,
    "duplicateOfId" text,
    serial integer NOT NULL,
    "partyReferenceNo" text
);

-- performance_certificates_serial_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE performance_certificates_serial_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- performance_certificates_serial_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE performance_certificates_serial_seq OWNED BY performance_certificates.serial;

-- price_quote; Type: TABLE; Schema: public; Owner: -
CREATE TABLE price_quote (
    id integer NOT NULL,
    party_name text NOT NULL,
    party_email text NOT NULL,
    item text NOT NULL,
    quantity numeric NOT NULL,
    unit text,
    al_qty_per_unit numeric NOT NULL,
    margin numeric,
    price_basis text NOT NULL,
    account_name text NOT NULL,
    account_email text NOT NULL,
    first_quote_date date NOT NULL,
    rev integer DEFAULT 1 NOT NULL,
    quote_date date NOT NULL,
    validity_date date NOT NULL,
    quoted_rate numeric NOT NULL,
    quote_al numeric NOT NULL,
    base_al numeric NOT NULL,
    discount_offered numeric DEFAULT 0 NOT NULL,
    fall_total numeric DEFAULT 0 NOT NULL,
    created_by text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    quotation_no text DEFAULT ''::text NOT NULL,
    docket_no text,
    erp_code text,
    bom_id text DEFAULT ''::text NOT NULL,
    markup_factor numeric DEFAULT 1 NOT NULL,
    closed_at timestamp(6) with time zone,
    closed_reason text
);

-- price_quote_event; Type: TABLE; Schema: public; Owner: -
CREATE TABLE price_quote_event (
    id integer NOT NULL,
    quote_id integer NOT NULL,
    at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    rev integer NOT NULL,
    kind text NOT NULL,
    base_al numeric NOT NULL,
    al_now numeric NOT NULL,
    move_pct numeric NOT NULL,
    rate_before numeric NOT NULL,
    new_rate numeric,
    discount_now numeric,
    discount_total numeric NOT NULL,
    message_ids text NOT NULL,
    mail_error text
);

-- price_quote_event_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE price_quote_event_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- price_quote_event_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE price_quote_event_id_seq OWNED BY price_quote_event.id;

-- price_quote_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE price_quote_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- price_quote_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE price_quote_id_seq OWNED BY price_quote.id;

-- ref_erp_item; Type: TABLE; Schema: public; Owner: -
CREATE TABLE ref_erp_item (
    code text NOT NULL,
    name text NOT NULL,
    label text NOT NULL,
    active boolean DEFAULT true NOT NULL
);

-- ref_party; Type: TABLE; Schema: public; Owner: -
CREATE TABLE ref_party (
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL
);

-- ref_picklist; Type: TABLE; Schema: public; Owner: -
CREATE TABLE ref_picklist (
    list_key text NOT NULL,
    sort_order integer NOT NULL,
    value text NOT NULL
);

-- ref_utility; Type: TABLE; Schema: public; Owner: -
CREATE TABLE ref_utility (
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL
);

-- rm_detail; Type: TABLE; Schema: public; Owner: -
CREATE TABLE rm_detail (
    id bigint NOT NULL,
    item_costing_id bigint NOT NULL,
    rm_name text NOT NULL,
    consumption numeric NOT NULL,
    unit text,
    rate numeric,
    rate_date date,
    amount numeric,
    consumption_source text NOT NULL,
    source_ref text,
    formula text
);

-- rm_detail_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE rm_detail_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- rm_detail_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE rm_detail_id_seq OWNED BY rm_detail.id;

-- rm_rate; Type: TABLE; Schema: public; Owner: -
CREATE TABLE rm_rate (
    rate_date date NOT NULL,
    rm_name text NOT NULL,
    rate numeric NOT NULL,
    rate_unit text,
    source_tab text NOT NULL
);

-- sheet_snapshot; Type: TABLE; Schema: public; Owner: -
CREATE TABLE sheet_snapshot (
    sheet_key text NOT NULL,
    tab_name text NOT NULL,
    row_no integer NOT NULL,
    data jsonb NOT NULL,
    synced_at timestamp with time zone DEFAULT now() NOT NULL
);

-- sync_log; Type: TABLE; Schema: public; Owner: -
CREATE TABLE sync_log (
    id bigint NOT NULL,
    job text NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    ok boolean,
    rows_read integer,
    rows_written integer,
    message text
);

-- sync_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE sync_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- sync_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE sync_log_id_seq OWNED BY sync_log.id;

-- sync_state; Type: TABLE; Schema: public; Owner: -
CREATE TABLE sync_state (
    job text NOT NULL,
    last_success_at timestamp with time zone,
    last_modified_cursor timestamp with time zone,
    detail jsonb
);

-- v_dashboard_counters; Type: VIEW; Schema: public; Owner: -
CREATE VIEW v_dashboard_counters AS
 SELECT count(*) AS total_records,
    count(*) FILTER (WHERE (enquiry_category = ANY (ARRAY['Tender'::text, 'Laser Tender'::text]))) AS tenders,
    count(*) FILTER (WHERE (enquiry_category = 'Purchase'::text)) AS purchases,
    count(*) FILTER (WHERE ((enquiry_category IS NULL) OR (enquiry_category <> ALL (ARRAY['Tender'::text, 'Laser Tender'::text, 'Purchase'::text])))) AS unclassified,
    count(*) FILTER (WHERE (COALESCE(btrim(quotation_no), ''::text) <> ''::text)) AS with_quotation
   FROM enquiry
  WHERE (deleted_at IS NULL);

-- v_duplicate_item_candidates; Type: VIEW; Schema: public; Owner: -
CREATE VIEW v_duplicate_item_candidates AS
 SELECT docket_no,
    lower(btrim(party_item_name)) AS party_item_key,
    propose_erp_item,
    count(*) AS lines,
    array_agg(id ORDER BY id) AS item_ids
   FROM enquiry_item
  WHERE ((deleted_at IS NULL) AND (COALESCE(party_item_name, ''::text) <> ''::text))
  GROUP BY docket_no, (lower(btrim(party_item_name))), propose_erp_item
 HAVING (count(*) > 1);

-- v_pending_dockets; Type: VIEW; Schema: public; Owner: -
CREATE VIEW v_pending_dockets AS
 SELECT column1,
    docket_no,
    enquiry_status,
    created_by,
    entry_datetime,
    enquiry_date,
    difference_in_days,
    party_name,
    enquiry_from_email,
    email_subject,
    reference_no,
    account_holder,
    enquiries_since_2018,
    orders_since_2018,
    matching_docket_no,
    party_business_activity_type,
    enquiry_type,
    enquiry_category,
    accept_regret_transfer,
    reason_regret_transfer,
    due_date,
    project_name,
    utility,
    enquiry_tender_no,
    att_specifications,
    att_gtp_format,
    att_title_block,
    gtp_requirement,
    csd_requirement,
    dd_requirement,
    sample_required,
    type_test_requirement,
    interest_pct,
    inspection_commission,
    erp_inquiry_voucher_no,
    erp_inquiry_voucher_date,
    qtn_submitted_for_verification,
    qtn_verified_by_d_roy,
    order_expectation,
    last_updated_comment,
    final_csd_attachment,
    csd_attachment_process,
    final_dd_attachment,
    dd_attachment_process,
    final_bom_attachment,
    bom_attachment_process,
    quotation_no,
    quotation_date,
    modified_by,
    acc_holder_contact_list,
    modified_at,
    duplicate_no,
    marketing_team_job_count,
    total_jobs,
    tender_docket_no_mkt,
    corrigendum_issued_date,
    corrigendum_attached,
    corrigendum_reviewed_by_acc_holder,
    enquiry_contact_person,
    terms_conditions,
    terms_conditions_1,
    enquiry_contact_no,
    forwarded_to_uic,
    allocated_to,
    lost_still_scope,
    contract_no,
    reverse_auction,
    cva_value,
    price_basis,
    status_note,
    rm_rate_al,
    rm_rate_cu,
    master,
    mirrored_at,
    smartsheet_row_id,
    source_sheet_id,
    legacy,
    row_version,
    created_at,
    updated_at,
    updated_by,
    deleted_at,
        CASE enquiry_category
            WHEN 'Laser Tender'::text THEN 1
            WHEN 'Purchase'::text THEN 2
            WHEN 'Bugetary'::text THEN 3
            WHEN 'Tender'::text THEN 3
            ELSE 4
        END AS priority_rank
   FROM enquiry e
  WHERE ((deleted_at IS NULL) AND ((quotation_no IS NULL) OR (btrim(quotation_no) = ''::text)))
  ORDER BY
        CASE enquiry_category
            WHEN 'Laser Tender'::text THEN 1
            WHEN 'Purchase'::text THEN 2
            WHEN 'Bugetary'::text THEN 3
            WHEN 'Tender'::text THEN 3
            ELSE 4
        END, enquiry_date DESC, docket_no DESC;

-- v_pending_item_proposals; Type: VIEW; Schema: public; Owner: -
CREATE VIEW v_pending_item_proposals AS
 SELECT id,
    docket_no,
    primary_column,
    party_item_name,
    utility,
    state,
    country,
    instruction_of_account_holder,
    remark_by_account_holder,
    ah_update_ts_attached,
    ah_update_gtp_attached,
    propose_old_quotation_no,
    conductor,
    armouring,
    voltage_grade,
    item_schedule,
    std_length,
    party_length,
    spec_master_available,
    propose_erp_item,
    remarks_of_proposer,
    all_technical_job_completed,
    comment_of_md_no_erp_code,
    duplicate_item,
    duplicate_item_2,
    enquiry_status,
    special_rate_requirement,
    special_value_addition_pct,
    special_rate_approval_dvg,
    qty,
    unit,
    freight,
    truck_type,
    gst_pct,
    firm_pct,
    mfg_pct,
    prof_pct,
    intt_pct,
    insp_pct,
    ttr_charges_pct,
    remarks_extra_consumption,
    freight_reviewed_by_logistic,
    destination_pin_code,
    actual_lg_pct,
    actual_non_chain_bom_id,
    quotation_no,
    akshat_approval_bom_lg,
    base_date,
    created_by,
    created_at_src,
    master,
    mirrored_at,
    item_list,
    smartsheet_row_id,
    source_sheet_id,
    legacy,
    row_version,
    created_at,
    updated_at,
    updated_by,
    deleted_at
   FROM enquiry_item i
  WHERE ((deleted_at IS NULL) AND (COALESCE(btrim(party_item_name), ''::text) <> ''::text) AND (COALESCE(btrim(propose_erp_item), ''::text) = ''::text) AND (COALESCE(btrim(remarks_of_proposer), ''::text) = ''::text) AND (COALESCE(instruction_of_account_holder, ''::text) <> 'STOP'::text));

-- attachment id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY attachment ALTER COLUMN id SET DEFAULT nextval('attachment_id_seq'::regclass);

-- audit_log id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY audit_log ALTER COLUMN id SET DEFAULT nextval('audit_log_id_seq'::regclass);

-- costing_review id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY costing_review ALTER COLUMN id SET DEFAULT nextval('costing_review_id_seq'::regclass);

-- costing_run id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY costing_run ALTER COLUMN id SET DEFAULT nextval('costing_run_id_seq'::regclass);

-- enquiry_item id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY enquiry_item ALTER COLUMN id SET DEFAULT nextval('enquiry_item_id_seq'::regclass);

-- freight_rate id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY freight_rate ALTER COLUMN id SET DEFAULT nextval('freight_rate_id_seq'::regclass);

-- item_costing id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY item_costing ALTER COLUMN id SET DEFAULT nextval('item_costing_id_seq'::regclass);

-- performance_certificates serial; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY performance_certificates ALTER COLUMN serial SET DEFAULT nextval('performance_certificates_serial_seq'::regclass);

-- price_quote id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY price_quote ALTER COLUMN id SET DEFAULT nextval('price_quote_id_seq'::regclass);

-- price_quote_event id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY price_quote_event ALTER COLUMN id SET DEFAULT nextval('price_quote_event_id_seq'::regclass);

-- rm_detail id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY rm_detail ALTER COLUMN id SET DEFAULT nextval('rm_detail_id_seq'::regclass);

-- sync_log id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY sync_log ALTER COLUMN id SET DEFAULT nextval('sync_log_id_seq'::regclass);

-- CostingScanRun CostingScanRun_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY "CostingScanRun"
    ADD CONSTRAINT "CostingScanRun_pkey" PRIMARY KEY (id);

-- SalesContract SalesContract_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY "SalesContract"
    ADD CONSTRAINT "SalesContract_pkey" PRIMARY KEY (id);

-- SmartsheetTender SmartsheetTender_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY "SmartsheetTender"
    ADD CONSTRAINT "SmartsheetTender_pkey" PRIMARY KEY (id);

-- SupplyHistory SupplyHistory_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY "SupplyHistory"
    ADD CONSTRAINT "SupplyHistory_pkey" PRIMARY KEY (id);

-- _CertSupplyHistory _CertSupplyHistory_AB_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY "_CertSupplyHistory"
    ADD CONSTRAINT "_CertSupplyHistory_AB_pkey" PRIMARY KEY ("A", "B");

-- app_setting app_setting_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY app_setting
    ADD CONSTRAINT app_setting_pkey PRIMARY KEY (key);

-- attachment attachment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY attachment
    ADD CONSTRAINT attachment_pkey PRIMARY KEY (id);

-- audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);

-- car car_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY car
    ADD CONSTRAINT car_pkey PRIMARY KEY (car_number);

-- costing_review costing_review_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY costing_review
    ADD CONSTRAINT costing_review_pkey PRIMARY KEY (id);

-- costing_run costing_run_docket_no_revision_key; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY costing_run
    ADD CONSTRAINT costing_run_docket_no_revision_key UNIQUE (docket_no, revision);

-- costing_run costing_run_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY costing_run
    ADD CONSTRAINT costing_run_pkey PRIMARY KEY (id);

-- drum_master drum_master_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY drum_master
    ADD CONSTRAINT drum_master_pkey PRIMARY KEY (drum_code);

-- drums_per_truck drums_per_truck_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY drums_per_truck
    ADD CONSTRAINT drums_per_truck_pkey PRIMARY KEY (drum_code, vehicle_type);

-- enquiry_item enquiry_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY enquiry_item
    ADD CONSTRAINT enquiry_item_pkey PRIMARY KEY (id);

-- enquiry_mail enquiry_mail_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY enquiry_mail
    ADD CONSTRAINT enquiry_mail_pkey PRIMARY KEY (thread_id);

-- enquiry enquiry_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY enquiry
    ADD CONSTRAINT enquiry_pkey PRIMARY KEY (docket_no);

-- erp_snapshot erp_snapshot_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY erp_snapshot
    ADD CONSTRAINT erp_snapshot_pkey PRIMARY KEY (table_name, row_no);

-- freight_rate freight_rate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY freight_rate
    ADD CONSTRAINT freight_rate_pkey PRIMARY KEY (id);

-- item_costing item_costing_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY item_costing
    ADD CONSTRAINT item_costing_pkey PRIMARY KEY (id);

-- logistics_history logistics_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY logistics_history
    ADD CONSTRAINT logistics_history_pkey PRIMARY KEY (snapshot_date, view, row_no);

-- non_chain_bom non_chain_bom_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY non_chain_bom
    ADD CONSTRAINT non_chain_bom_pkey PRIMARY KEY (bom_id, rm_name);

-- page_summary page_summary_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY page_summary
    ADD CONSTRAINT page_summary_pkey PRIMARY KEY (href);

-- performance_certificates performance_certificates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY performance_certificates
    ADD CONSTRAINT performance_certificates_pkey PRIMARY KEY (id);

-- price_quote_event price_quote_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY price_quote_event
    ADD CONSTRAINT price_quote_event_pkey PRIMARY KEY (id);

-- price_quote price_quote_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY price_quote
    ADD CONSTRAINT price_quote_pkey PRIMARY KEY (id);

-- ref_erp_item ref_erp_item_label_key; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY ref_erp_item
    ADD CONSTRAINT ref_erp_item_label_key UNIQUE (label);

-- ref_erp_item ref_erp_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY ref_erp_item
    ADD CONSTRAINT ref_erp_item_pkey PRIMARY KEY (code);

-- ref_party ref_party_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY ref_party
    ADD CONSTRAINT ref_party_pkey PRIMARY KEY (name);

-- ref_picklist ref_picklist_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY ref_picklist
    ADD CONSTRAINT ref_picklist_pkey PRIMARY KEY (list_key, sort_order);

-- ref_utility ref_utility_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY ref_utility
    ADD CONSTRAINT ref_utility_pkey PRIMARY KEY (name);

-- rm_detail rm_detail_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY rm_detail
    ADD CONSTRAINT rm_detail_pkey PRIMARY KEY (id);

-- rm_rate rm_rate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY rm_rate
    ADD CONSTRAINT rm_rate_pkey PRIMARY KEY (rate_date, rm_name, source_tab);

-- sheet_snapshot sheet_snapshot_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY sheet_snapshot
    ADD CONSTRAINT sheet_snapshot_pkey PRIMARY KEY (sheet_key, tab_name, row_no);

-- sync_log sync_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY sync_log
    ADD CONSTRAINT sync_log_pkey PRIMARY KEY (id);

-- sync_state sync_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY sync_state
    ADD CONSTRAINT sync_state_pkey PRIMARY KEY (job);

-- CostingScanRun_startedAt_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX "CostingScanRun_startedAt_idx" ON "CostingScanRun" USING btree ("startedAt");

-- SalesContract_quotationNumber_itemCode_key; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX "SalesContract_quotationNumber_itemCode_key" ON "SalesContract" USING btree ("quotationNumber", "itemCode");

-- SmartsheetTender_docketNumber_key; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX "SmartsheetTender_docketNumber_key" ON "SmartsheetTender" USING btree ("docketNumber");

-- SupplyHistory_saleBillNumber_itemCode_key; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX "SupplyHistory_saleBillNumber_itemCode_key" ON "SupplyHistory" USING btree ("saleBillNumber", "itemCode");

-- _CertSupplyHistory_B_index; Type: INDEX; Schema: public; Owner: -
CREATE INDEX "_CertSupplyHistory_B_index" ON "_CertSupplyHistory" USING btree ("B");

-- attachment_docket_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX attachment_docket_idx ON attachment USING btree (docket_no);

-- attachment_ss_uq; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX attachment_ss_uq ON attachment USING btree (smartsheet_attachment_id) WHERE (smartsheet_attachment_id IS NOT NULL);

-- audit_log_pk_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX audit_log_pk_idx ON audit_log USING btree (table_name, pk, at DESC);

-- enquiry_account_holder_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_account_holder_idx ON enquiry USING btree (account_holder);

-- enquiry_allocated_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_allocated_idx ON enquiry USING btree (allocated_to);

-- enquiry_enquiry_date_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_enquiry_date_idx ON enquiry USING btree (enquiry_date DESC);

-- enquiry_item_docket_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_item_docket_idx ON enquiry_item USING btree (docket_no);

-- enquiry_item_erp_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_item_erp_idx ON enquiry_item USING btree (propose_erp_item);

-- enquiry_item_smartsheet_row_uq; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX enquiry_item_smartsheet_row_uq ON enquiry_item USING btree (source_sheet_id, smartsheet_row_id) WHERE (smartsheet_row_id IS NOT NULL);

-- enquiry_item_updated_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_item_updated_idx ON enquiry_item USING btree (updated_at);

-- enquiry_item_utility_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_item_utility_idx ON enquiry_item USING btree (utility);

-- enquiry_mail_docket_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_mail_docket_idx ON enquiry_mail USING btree (docket_no);

-- enquiry_mail_status_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_mail_status_idx ON enquiry_mail USING btree (status, first_seen_at DESC);

-- enquiry_party_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_party_idx ON enquiry USING btree (party_name);

-- enquiry_quotation_no_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_quotation_no_idx ON enquiry USING btree (quotation_no);

-- enquiry_smartsheet_row_uq; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX enquiry_smartsheet_row_uq ON enquiry USING btree (source_sheet_id, smartsheet_row_id) WHERE (smartsheet_row_id IS NOT NULL);

-- enquiry_updated_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX enquiry_updated_idx ON enquiry USING btree (updated_at);

-- freight_rate_pin_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX freight_rate_pin_idx ON freight_rate USING btree (to_pin, vehicle_type);

-- non_chain_bom_erp_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX non_chain_bom_erp_idx ON non_chain_bom USING btree (erp_code);

-- performance_certificates_duplicateOfId_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX "performance_certificates_duplicateOfId_idx" ON performance_certificates USING btree ("duplicateOfId");

-- performance_certificates_serial_key; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX performance_certificates_serial_key ON performance_certificates USING btree (serial);

-- price_quote_event_quote_id_idx; Type: INDEX; Schema: public; Owner: -
CREATE INDEX price_quote_event_quote_id_idx ON price_quote_event USING btree (quote_id);

-- sheet_snapshot_gin; Type: INDEX; Schema: public; Owner: -
CREATE INDEX sheet_snapshot_gin ON sheet_snapshot USING gin (data);

-- _CertSupplyHistory _CertSupplyHistory_A_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY "_CertSupplyHistory"
    ADD CONSTRAINT "_CertSupplyHistory_A_fkey" FOREIGN KEY ("A") REFERENCES performance_certificates(id) ON UPDATE CASCADE ON DELETE CASCADE;

-- _CertSupplyHistory _CertSupplyHistory_B_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY "_CertSupplyHistory"
    ADD CONSTRAINT "_CertSupplyHistory_B_fkey" FOREIGN KEY ("B") REFERENCES "SupplyHistory"(id) ON UPDATE CASCADE ON DELETE CASCADE;

-- attachment attachment_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY attachment
    ADD CONSTRAINT attachment_item_id_fkey FOREIGN KEY (item_id) REFERENCES enquiry_item(id);

-- costing_review costing_review_run_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY costing_review
    ADD CONSTRAINT costing_review_run_id_fkey FOREIGN KEY (run_id) REFERENCES costing_run(id) ON DELETE CASCADE;

-- item_costing item_costing_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY item_costing
    ADD CONSTRAINT item_costing_item_id_fkey FOREIGN KEY (item_id) REFERENCES enquiry_item(id);

-- item_costing item_costing_run_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY item_costing
    ADD CONSTRAINT item_costing_run_id_fkey FOREIGN KEY (run_id) REFERENCES costing_run(id) ON DELETE CASCADE;

-- performance_certificates performance_certificates_duplicateOfId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY performance_certificates
    ADD CONSTRAINT "performance_certificates_duplicateOfId_fkey" FOREIGN KEY ("duplicateOfId") REFERENCES performance_certificates(id) ON UPDATE CASCADE ON DELETE SET NULL;

-- price_quote_event price_quote_event_quote_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY price_quote_event
    ADD CONSTRAINT price_quote_event_quote_id_fkey FOREIGN KEY (quote_id) REFERENCES price_quote(id) ON UPDATE CASCADE ON DELETE RESTRICT;

-- rm_detail rm_detail_item_costing_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY rm_detail
    ADD CONSTRAINT rm_detail_item_costing_id_fkey FOREIGN KEY (item_costing_id) REFERENCES item_costing(id) ON DELETE CASCADE;
