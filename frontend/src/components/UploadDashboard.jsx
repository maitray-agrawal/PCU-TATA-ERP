import React, { useState, useEffect } from "react";

export default function UploadDashboard({ onUploadSuccess }) {
  const [activeTab, setActiveTab] = useState("layerA"); // 'layerA', 'layerB', 'layerC'
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isDragActive, setIsDragActive] = useState(false);
  const [syncState, setSyncState] = useState({ status: "idle", progress: "", data: null });
  
  // Configuration states for Layer C
  const [threshold, setThreshold] = useState(0.20);
  const [duplicateMode, setDuplicateMode] = useState("update");
  const [uploadUser, setUploadUser] = useState("System Admin");

  // Pagination & Filters for History
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLimit] = useState(5);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPages, setHistoryPages] = useState(0);
  const [historyStatusFilter, setHistoryStatusFilter] = useState("");
  const [historyFilenameSearch, setHistoryFilenameSearch] = useState("");
  const [historyUserSearch, setHistoryUserSearch] = useState("");
  const [historyList, setHistoryList] = useState([]);

  // Pagination & Filters for Ingestion Logs
  const [logsPage, setLogsPage] = useState(1);
  const [logsLimit] = useState(5);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsPages, setLogsPages] = useState(0);
  const [logsFilenameFilter, setLogsFilenameFilter] = useState("");
  const [ingestionLogs, setIngestionLogs] = useState([]);
  const [expandedLogId, setExpandedLogId] = useState(null);

  // Modal active state for post-ingestion detailed report
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [summaryData, setSummaryData] = useState(null);
  const [activeSummaryIndex, setActiveSummaryIndex] = useState(0);

  // Conflict resolution state
  const [conflictData, setConflictData] = useState(null); // stores { conflicts: [...] } if 409 caught
  const [currentFilesContext, setCurrentFilesContext] = useState([]); // stores files for override retry

  // History / Logs secondary tab switcher
  const [bottomTab, setBottomTab] = useState("history"); // 'history', 'exceptions'

  // Admin & Onboarding states
  const [adminSubTab, setAdminSubTab] = useState("onboard"); // 'onboard', 'reset', 'versions'
  const [onboardMappingType, setOnboardMappingType] = useState("student_master");
  const [onboardStep, setOnboardStep] = useState(1); // 1: Upload, 2: Map Fields, 3: Success Ingestion
  const [analysisResult, setAnalysisResult] = useState(null);
  const [userMappings, setUserMappings] = useState({});
  const [mappingName, setMappingName] = useState("");
  const [mappingSheetName, setMappingSheetName] = useState("");
  const [onboardError, setOnboardError] = useState("");
  const [onboardStatus, setOnboardStatus] = useState("idle"); // 'idle', 'analyzing', 'saving', 'ingesting', 'success'
  const [onboardFile, setOnboardFile] = useState(null);
  const [onboardDetails, setOnboardDetails] = useState(null);

  // Reset states
  const [resetStatus, setResetStatus] = useState("idle");
  const [resetMessage, setResetMessage] = useState("");
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);
  const [selectedResetTarget, setSelectedResetTarget] = useState("");

  // Saved mapping configurations
  const [savedMappings, setSavedMappings] = useState([]);

  const API_BASE = "http://localhost:8000/api/v1";

  const fetchSavedMappings = async () => {
    try {
      const response = await fetch(`${API_BASE}/mapping/list`);
      if (response.ok) {
        const data = await response.json();
        setSavedMappings(data || []);
      }
    } catch (error) {
      console.error("Failed to fetch dynamic mappings list:", error);
    }
  };

  useEffect(() => {
    if (activeTab === "adminControls") {
      fetchSavedMappings();
    }
  }, [activeTab, adminSubTab]);

  const getTargetFieldsForType = (type) => {
    if (type === "student_master") {
      return [
        "per_no", "ticket_no", "full_name", "gender", "dob", "contact_no", 
        "email", "address", "district", "state", "pincode", "father_name", 
        "mother_name", "last_name", "religion", "cast_category", "blood_group", 
        "mother_tongue", "marital_status", "quess_batch_no", 
        "qualification_education", "date_of_joining", "date_of_admission", 
        "stream_branch", "tenth_percentage", "twelfth_iti_percentage", 
        "prior_institute", "enrollment_gaps"
      ];
    } else if (type === "compliance") {
      return [
        "per_no", "is_lc_submitted", "pending_documents_array", 
        "admission_status", "bank_name", "account_no", "ifsc_code"
      ];
    } else if (type === "attendance") {
      return [
        "per_no", "date", "status", "shift", "in_time", "out_time", 
        "total_hours", "remarks", "employee_grade", "psa", "psa_text", "cost_centre"
      ];
    }
    return [];
  };

  const getFieldLabel = (field) => {
    return field
      .split("_")
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  const handleAnalyzeFile = async (file) => {
    if (!file) return;
    setOnboardFile(file);
    setOnboardStatus("analyzing");
    setOnboardError("");
    setOnboardStep(1);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch(`${API_BASE}/mapping/analyze`, {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (response.ok) {
        setAnalysisResult(data);
        // Initialize userMappings with suggestions
        const initialMappings = {};
        const targetFields = getTargetFieldsForType(onboardMappingType);
        targetFields.forEach(field => {
          initialMappings[field] = data.suggestions[field] || "";
        });
        setUserMappings(initialMappings);
        
        // Auto-generate mapping name
        const timestamp = new Date().toLocaleString();
        setMappingName(`Mapping for ${file.name} (${timestamp})`);
        setMappingSheetName(data.sheet_name || "");
        
        setOnboardStatus("idle");
        setOnboardStep(2);
      } else {
        setOnboardError(data.detail || data.error || "Analysis failed.");
        setOnboardStatus("idle");
      }
    } catch (err) {
      setOnboardError("Network error occurred during analysis.");
      setOnboardStatus("idle");
    }
  };

  const handleSaveAndIngest = async () => {
    setOnboardStatus("saving");
    setOnboardError("");
    
    // Validate mapping
    if (!userMappings.per_no) {
      setOnboardError("Missing unique identifier: 'per_no' field must be mapped.");
      setOnboardStatus("idle");
      return;
    }
    if (onboardMappingType === "attendance" && (!userMappings.date || !userMappings.status)) {
      setOnboardError("Missing required fields: Attendance mappings must include 'date' and 'status'.");
      setOnboardStatus("idle");
      return;
    }

    try {
      // 1. Save and Activate Mapping
      const nextVersion = savedMappings.filter(m => m.mapping_type === onboardMappingType).length + 1;
      const savePayload = {
        version: nextVersion,
        name: mappingName || `Custom Mapping Version ${nextVersion}`,
        mapping_type: onboardMappingType,
        mapping_json: userMappings,
        sheet_name: mappingSheetName || null,
        is_active: true
      };

      const saveResponse = await fetch(`${API_BASE}/mapping/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(savePayload),
      });

      if (!saveResponse.ok) {
        const saveErr = await saveResponse.json();
        setOnboardError(`Failed to save mapping: ${saveErr.detail || saveErr.error}`);
        setOnboardStatus("idle");
        return;
      }

      // 2. Mapping is now active. Let's run the ingestion!
      setOnboardStatus("ingesting");
      
      const formData = new FormData();
      formData.append("file", onboardFile);

      let ingestUrl = "";
      if (onboardMappingType === "attendance") {
        const params = new URLSearchParams({
          override: "true",
          threshold: threshold.toString(),
          duplicate_mode: duplicateMode,
          upload_user: uploadUser
        });
        ingestUrl = `${API_BASE}/sync/upload-multiple?${params.toString()}`;
        formData.append("files", onboardFile);
      } else {
        ingestUrl = `${API_BASE}/sync/upload?override=true`;
      }

      const ingestResponse = await fetch(ingestUrl, {
        method: "POST",
        body: formData,
      });

      const ingestData = await ingestResponse.json();

      if (ingestResponse.ok) {
        setOnboardDetails(ingestData);
        setOnboardStatus("success");
        setOnboardStep(3);
        fetchSavedMappings();
        if (onUploadSuccess) onUploadSuccess();
      } else {
        setOnboardError(`Mapping saved successfully, but ingestion failed: ${ingestData.detail || ingestData.error || "Ingestion aborted."}`);
        setOnboardStatus("idle");
      }
    } catch (err) {
      setOnboardError("Network/Server error during saving or ingestion.");
      setOnboardStatus("idle");
    }
  };

  const handleResetSystem = async (target) => {
    setResetStatus("loading");
    setResetMessage("");
    try {
      const response = await fetch(`${API_BASE}/admin/reset?target=${target}`, {
        method: "POST",
      });
      const data = await response.json();
      if (response.ok) {
        setResetStatus("success");
        setResetMessage(data.message || `Target '${target}' successfully wiped.`);
        fetchHistory();
        fetchIngestionLogs();
        fetchSavedMappings();
        if (onUploadSuccess) onUploadSuccess();
      } else {
        setResetStatus("error");
        setResetMessage(data.detail || data.error || "Reset operation failed.");
      }
    } catch (error) {
      setResetStatus("error");
      setResetMessage("Network failure during reset invocation.");
    }
  };

  const handleSetActiveMapping = async (id) => {
    try {
      const response = await fetch(`${API_BASE}/mapping/set-active/${id}`, {
        method: "POST",
      });
      if (response.ok) {
        fetchSavedMappings();
      } else {
        alert("Failed to activate mapping configuration.");
      }
    } catch (err) {
      console.error("Error setting active mapping:", err);
    }
  };

  const fetchHistory = async () => {
    try {
      const params = new URLSearchParams({
        page: historyPage.toString(),
        limit: historyLimit.toString(),
      });
      if (historyStatusFilter) params.append("status", historyStatusFilter);
      if (historyFilenameSearch) params.append("filename", historyFilenameSearch);
      if (historyUserSearch) params.append("upload_user", historyUserSearch);

      const response = await fetch(`${API_BASE}/attendance/upload-history?${params.toString()}`);
      if (response.ok) {
        const data = await response.json();
        setHistoryList(data.items || []);
        setHistoryTotal(data.total || 0);
        setHistoryPages(data.pages || 0);
      }
    } catch (error) {
      console.error("Failed to fetch upload history:", error);
    }
  };

  const fetchIngestionLogs = async () => {
    try {
      const params = new URLSearchParams({
        page: logsPage.toString(),
        limit: logsLimit.toString(),
      });
      if (logsFilenameFilter) params.append("filename", logsFilenameFilter);

      const response = await fetch(`${API_BASE}/attendance/ingestion-logs?${params.toString()}`);
      if (response.ok) {
        const data = await response.json();
        setIngestionLogs(data.items || []);
        setLogsTotal(data.total || 0);
        setLogsPages(data.pages || 0);
      }
    } catch (error) {
      console.error("Failed to fetch ingestion error logs:", error);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [syncState.status, historyPage, historyStatusFilter, historyFilenameSearch, historyUserSearch]);

  useEffect(() => {
    fetchIngestionLogs();
  }, [syncState.status, logsPage, logsFilenameFilter]);

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = Array.from(e.dataTransfer.files);
      if (activeTab === "layerC") {
        setSelectedFiles(files);
        triggerSync(files, activeTab, true);
      } else {
        const singleFile = [files[0]];
        setSelectedFiles(singleFile);
        triggerSync(singleFile, activeTab, true);
      }
    }
  };

  const handleSelectFile = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      if (activeTab === "layerC") {
        setSelectedFiles(files);
        triggerSync(files, activeTab, true);
      } else {
        const singleFile = [files[0]];
        setSelectedFiles(singleFile);
        triggerSync(singleFile, activeTab, true);
      }
    }
  };

  const triggerSync = async (files, layerType, isOverride = false) => {
    setSyncState({ status: "loading", progress: "Syncing spreadsheet records...", data: null });
    setConflictData(null);
    setCurrentFilesContext(files);

    const formData = new FormData();
    let url = "";

    if (layerType === "layerC") {
      files.forEach((file) => {
        formData.append("files", file);
      });
      const params = new URLSearchParams({
        override: isOverride.toString(),
        threshold: threshold.toString(),
        duplicate_mode: duplicateMode,
        upload_user: uploadUser
      });
      url = `${API_BASE}/sync/upload-multiple?${params.toString()}`;
    } else {
      formData.append("file", files[0]);
      url = `${API_BASE}/sync/upload?override=${isOverride}`;
    }

    try {
      const response = await fetch(url, {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (response.ok) {
        setSyncState({
          status: "success",
          progress: layerType === "layerC" 
            ? `Successfully ingested ${files.length} daily attendance workbook(s). Check the ingestion summary for details.` 
            : `Source ${layerType === "layerA" ? "Layer A" : "Layer B"} records synced permanently!`,
          data: data,
        });
        setSelectedFiles([]);
        if (layerType === "layerC" && data.details) {
          setSummaryData(data.details);
          setShowSummaryModal(true);
          setActiveSummaryIndex(0);
        }
        if (onUploadSuccess) onUploadSuccess();
      } else if (response.status === 409) {
        const errorDetail = data.detail || {};
        setConflictData(errorDetail);
        setSyncState({
          status: "error",
          progress: "Sync Blocked: Duplicate records or attendance logs intercepted.",
          data: data,
        });
      } else {
        setSyncState({
          status: "error",
          progress: data.detail || data.error || "Synchronisation pipeline aborted.",
          data: data,
        });
      }
    } catch (error) {
      setSyncState({
        status: "error",
        progress: "Network connectivity failed during synchronization.",
        data: null,
      });
    }
  };

  const handleOverrideExecute = () => {
    if (currentFilesContext.length > 0) {
      triggerSync(currentFilesContext, activeTab, true);
    }
  };

  const handleAbortExecute = () => {
    setConflictData(null);
    setCurrentFilesContext([]);
    setSelectedFiles([]);
    setSyncState({ status: "idle", progress: "Transaction aborted by user.", data: null });
  };

  const handleViewHistoryDetails = (item) => {
    const detailObj = {
      filename: item.filename,
      status: item.upload_status,
      reason: item.failure_reason || "",
      rows_read: item.rows_processed,
      rows_inserted: item.rows_inserted,
      rows_updated: item.rows_updated,
      rows_skipped: item.rows_skipped,
      duplicate_rows: item.rows_processed - item.rows_inserted - item.rows_updated - (item.rows_processed - item.rows_skipped),
      validation_errors: item.failure_reason ? [item.failure_reason] : []
    };
    setSummaryData([detailObj]);
    setShowSummaryModal(true);
    setActiveSummaryIndex(0);
  };

  const layerMeta = {
    layerA: {
      title: "Source Layer A: Induction Data",
      desc: "Upload student identity, demographics, qualifications (12th vs ITI) and initial academic grades.",
      download: `${API_BASE}/samples/download/layerA`,
      color: "brand",
      border: "border-brand-500/40",
      text: "text-brand-400"
    },
    layerB: {
      title: "Source Layer B: Document Pending List",
      desc: "Upload compliance Leaving Certificate (LC) statuses, pending paperwork lists, and finance bank details.",
      download: `${API_BASE}/samples/download/layerB`,
      color: "amber",
      border: "border-amber-500/40",
      text: "text-amber-400"
    },
    layerC: {
      title: "Source Layer C: PNPC Daily Attendance",
      desc: "Upload daily PNPC attendance export (.xlsx, .xls, .xlsb, or .csv). Required columns: Per No, Date, Remarks. Normalizes dates, times, and tracks ingestion history.",
      download: `${API_BASE}/samples/download/layerC`,
      color: "sky",
      border: "border-sky-500/40",
      text: "text-sky-400"
    }
  };

  const currentMeta = layerMeta[activeTab] || {
    title: "Admin Tools",
    desc: "Manage custom spreadsheets mappings and reset data",
    color: "rose",
    border: "border-rose-500/40",
    text: "text-rose-400"
  };

  return (
    <div className="glass-panel rounded-2xl p-6 shadow-xl border border-dark-border mb-8 animate-slide-up relative">
      
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-dark-border pb-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <span className="w-3 h-3 bg-brand-500 rounded-full animate-pulse-slow"></span>
            ERP Data Ingestion Gateway
          </h2>
          <p className="text-slate-400 text-sm mt-1">Ingest operational spreadsheets to permanently sync registration ledgers.</p>
        </div>
        
        {/* Template Downloads */}
        <div className="flex flex-wrap gap-2 mt-4 sm:mt-0">
          <a
            href={layerMeta.layerA.download}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-500/30 hover:border-emerald-400 text-emerald-400 text-xs font-semibold hover:bg-emerald-900/20 transition-all hover-scale"
          >
            📥 Source Layer A Template
          </a>
          <a
            href={layerMeta.layerB.download}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-950/40 border border-amber-500/30 hover:border-amber-400 text-amber-400 text-xs font-semibold hover:bg-amber-900/20 transition-all hover-scale"
          >
            📥 Source Layer B Template
          </a>
          <a
            href={layerMeta.layerC.download}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sky-950/40 border border-sky-500/30 hover:border-sky-400 text-sky-400 text-xs font-semibold hover:bg-sky-900/20 transition-all hover-scale"
          >
            📥 Source Layer C Template
          </a>
        </div>
      </div>

      {/* CORE LAYER TABS */}
      <div className="flex border-b border-dark-border mb-6 overflow-x-auto scrollbar-none">
        <button
          onClick={() => { setActiveTab("layerA"); setConflictData(null); setSyncState({ status: "idle" }); }}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-all ${
            activeTab === "layerA" ? "border-brand-500 text-brand-400" : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          Source Layer A: Demographics
        </button>
        <button
          onClick={() => { setActiveTab("layerB"); setConflictData(null); setSyncState({ status: "idle" }); }}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-all ${
            activeTab === "layerB" ? "border-amber-500 text-amber-400" : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          Source Layer B: Compliance
        </button>
        <button
          onClick={() => { setActiveTab("layerC"); setConflictData(null); setSyncState({ status: "idle" }); }}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-all ${
            activeTab === "layerC" ? "border-sky-500 text-sky-400" : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          Source Layer C: PNPC Daily Attendance
        </button>
        <button
          onClick={() => { setActiveTab("adminControls"); setConflictData(null); setSyncState({ status: "idle" }); }}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-all ${
            activeTab === "adminControls" ? "border-rose-500 text-rose-400" : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          🛠️ Admin Controls & Mappings
        </button>
      </div>

      {activeTab === "adminControls" ? (
        <div className="space-y-6">
          {/* Admin Subtabs */}
          <div className="flex gap-2 p-1 bg-dark-bg/60 border border-dark-border/40 rounded-xl max-w-md">
            <button
              onClick={() => setAdminSubTab("onboard")}
              className={`flex-1 py-2 px-3 text-xs font-bold rounded-lg transition-all ${
                adminSubTab === "onboard" ? "bg-rose-500/20 text-rose-400 border border-rose-500/30" : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              🔄 Onboard Custom Sheet
            </button>
            <button
              onClick={() => setAdminSubTab("versions")}
              className={`flex-1 py-2 px-3 text-xs font-bold rounded-lg transition-all ${
                adminSubTab === "versions" ? "bg-rose-500/20 text-rose-400 border border-rose-500/30" : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              📋 Mapping Versions
            </button>
            <button
              onClick={() => setAdminSubTab("reset")}
              className={`flex-1 py-2 px-3 text-xs font-bold rounded-lg transition-all ${
                adminSubTab === "reset" ? "bg-rose-500/20 text-rose-400 border border-rose-500/30" : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              ⚠️ System Data Reset
            </button>
          </div>

          {/* SUBTAB 1: ONBOARDING STEPPER */}
          {adminSubTab === "onboard" && (
            <div className="p-5 rounded-xl border border-dark-border/80 bg-dark-panel/30 space-y-6 animate-fade-in">
              <div className="flex items-center justify-between border-b border-dark-border/40 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-100">Schema-Agnostic File Onboarding Stepper</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Map custom column structures to the relational ERP registry database.</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${onboardStep >= 1 ? "bg-rose-500 text-white animate-pulse" : "bg-dark-border text-slate-400"}`}>1</span>
                  <span className="w-4 h-0.5 bg-dark-border"></span>
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${onboardStep >= 2 ? "bg-rose-500 text-white animate-pulse" : "bg-dark-border text-slate-400"}`}>2</span>
                  <span className="w-4 h-0.5 bg-dark-border"></span>
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${onboardStep >= 3 ? "bg-rose-500 text-white" : "bg-dark-border text-slate-400"}`}>3</span>
                </div>
              </div>

              {/* STEP 1: SELECT TYPE & UPLOAD FILE */}
              {onboardStep === 1 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div 
                      onClick={() => setOnboardMappingType("student_master")}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${onboardMappingType === "student_master" ? "border-brand-500 bg-brand-950/15" : "border-dark-border bg-dark-bg/20 hover:border-slate-700"}`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-bold text-slate-200">Layer A: Student Master</span>
                        <span className={`w-2 h-2 rounded-full ${onboardMappingType === "student_master" ? "bg-brand-500" : "bg-slate-700"}`}></span>
                      </div>
                      <p className="text-[10px] text-slate-400">For student profiles, batch info, demographic registers, and basic qualification percentages.</p>
                    </div>
                    
                    <div 
                      onClick={() => setOnboardMappingType("compliance")}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${onboardMappingType === "compliance" ? "border-amber-500 bg-amber-950/15" : "border-dark-border bg-dark-bg/20 hover:border-slate-700"}`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-bold text-slate-200">Layer B: Compliance & Finance</span>
                        <span className={`w-2 h-2 rounded-full ${onboardMappingType === "compliance" ? "bg-amber-500" : "bg-slate-700"}`}></span>
                      </div>
                      <p className="text-[10px] text-slate-400">For leaving certificate (LC) statuses, pending lists, and bank account/IFSC data mappings.</p>
                    </div>

                    <div 
                      onClick={() => setOnboardMappingType("attendance")}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${onboardMappingType === "attendance" ? "border-sky-500 bg-sky-950/15" : "border-dark-border bg-dark-bg/20 hover:border-slate-700"}`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-bold text-slate-200">Layer C: PNPC Attendance</span>
                        <span className={`w-2 h-2 rounded-full ${onboardMappingType === "attendance" ? "bg-sky-500" : "bg-slate-700"}`}></span>
                      </div>
                      <p className="text-[10px] text-slate-400">For daily shift records, punch times, and status (remarks) logs matching student profiles.</p>
                    </div>
                  </div>

                  <div className="border border-dark-border bg-dark-panel/20 p-6 rounded-xl flex flex-col items-center justify-center text-center">
                    {onboardStatus === "analyzing" ? (
                      <div className="py-6 flex flex-col items-center gap-3">
                        <div className="w-8 h-8 border-4 border-rose-500 border-t-transparent rounded-full animate-spin"></div>
                        <span className="text-xs text-rose-400 font-semibold animate-pulse">Running Ingestion Pipeline Structural Parser...</span>
                      </div>
                    ) : (
                      <>
                        <input
                          type="file"
                          id="onboard-file-upload"
                          accept=".xlsx,.xls,.xlsb,.csv"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              handleAnalyzeFile(e.target.files[0]);
                            }
                          }}
                        />
                        <label htmlFor="onboard-file-upload" className="cursor-pointer flex flex-col items-center">
                          <svg className="w-12 h-12 text-slate-500 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                          <span className="text-rose-400 font-semibold hover:underline text-sm font-bold">Select operational spreadsheet to analyze</span>
                          <p className="text-[10px] text-slate-500 mt-1">Accepts Excel/XLSB/CSV file structures.</p>
                        </label>
                      </>
                    )}
                  </div>

                  {onboardError && (
                    <div className="p-3 bg-rose-950/20 border border-rose-500/20 text-rose-300 text-xs rounded-lg font-mono">
                      ❌ {onboardError}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: MAP FIELDS */}
              {onboardStep === 2 && analysisResult && (
                <div className="space-y-6 animate-fade-in">
                  <div className="p-3 bg-sky-950/15 border border-sky-500/25 rounded-lg text-xs text-slate-300">
                    💡 <strong>Spreadsheet parsed successfully!</strong> We detected <strong>{analysisResult.columns.length} columns</strong>. Below are our suggested mapping connections. Please verify and customize.
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* MAPPING DROPDOWNS */}
                    <div className="space-y-4">
                      <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wide border-b border-dark-border/40 pb-1.5">Configure Target Database Fields</h4>
                      <div className="space-y-3 max-h-[380px] overflow-y-auto pr-2 scrollbar-thin">
                        {getTargetFieldsForType(onboardMappingType).map(field => {
                          const isRequired = field === "per_no" || (onboardMappingType === "attendance" && (field === "date" || field === "status"));
                          return (
                            <div key={field} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 bg-dark-bg/40 border border-dark-border/40 rounded-lg">
                              <span className="text-xs text-slate-300 font-semibold flex items-center gap-1">
                                {getFieldLabel(field)}
                                {isRequired && <span className="text-rose-500 font-bold">*</span>}
                              </span>
                              <select
                                value={userMappings[field] || ""}
                                onChange={(e) => {
                                  setUserMappings(prev => ({ ...prev, [field]: e.target.value }));
                                }}
                                className="bg-dark-panel border border-dark-border/60 text-slate-300 text-xs rounded px-2 py-1 outline-none focus:border-rose-500 w-full sm:w-[220px]"
                              >
                                <option value="">-- Ignored / Not Mapped --</option>
                                {analysisResult.columns.map(col => (
                                  <option key={col} value={col}>{col}</option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* DATA PREVIEW */}
                    <div className="space-y-4">
                      <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wide border-b border-dark-border/40 pb-1.5">File Row Data Preview (First 5 Rows)</h4>
                      <div className="overflow-x-auto border border-dark-border/60 rounded-xl bg-dark-bg/20">
                        <table className="w-full text-[10px] text-left border-collapse">
                          <thead>
                            <tr className="bg-dark-panel border-b border-dark-border text-slate-300 font-bold">
                              {analysisResult.columns.map(col => (
                                <th key={col} className="p-2 whitespace-nowrap">{col}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-dark-border/40 text-slate-400">
                            {analysisResult.sample_rows.map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-dark-panel/20 animate-fade-in">
                                {analysisResult.columns.map(col => (
                                  <td key={col} className="p-2 whitespace-nowrap truncate max-w-[120px]" title={String(row[col] || "")}>
                                    {String(row[col] !== null && row[col] !== undefined ? row[col] : "")}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* SAVE FORM & EXECUTE */}
                  <div className="border-t border-dark-border/60 pt-4 flex flex-col sm:flex-row gap-4 justify-between items-end">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full sm:max-w-xl text-left">
                      <div>
                        <label className="block text-slate-400 text-[10px] font-bold mb-1">Mapping Configuration Name</label>
                        <input
                          type="text"
                          value={mappingName}
                          onChange={(e) => setMappingName(e.target.value)}
                          className="w-full bg-dark-bg/60 border border-dark-border/60 text-slate-200 text-xs rounded-lg px-3 py-2 outline-none focus:border-rose-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 text-[10px] font-bold mb-1">Target Excel Sheet Name (Optional)</label>
                        <input
                          type="text"
                          value={mappingSheetName}
                          onChange={(e) => setMappingSheetName(e.target.value)}
                          placeholder="e.g. Sheet1, or empty for auto-detect"
                          className="w-full bg-dark-bg/60 border border-dark-border/60 text-slate-200 text-xs rounded-lg px-3 py-2 outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => { setOnboardStep(1); setAnalysisResult(null); }}
                        className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                        disabled={onboardStatus === "saving" || onboardStatus === "ingesting"}
                      >
                        Back
                      </button>
                      <button
                        onClick={handleSaveAndIngest}
                        className="px-4 py-2 rounded-lg bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white text-xs font-bold transition-all shadow-lg shadow-rose-950/20"
                        disabled={onboardStatus === "saving" || onboardStatus === "ingesting"}
                      >
                        {onboardStatus === "saving" ? "Saving Mapping..." : onboardStatus === "ingesting" ? "Processing Dataset..." : "Save Active & Start Ingest"}
                      </button>
                    </div>
                  </div>

                  {onboardError && (
                    <div className="p-3 bg-rose-950/20 border border-rose-500/20 text-rose-300 text-xs rounded-lg font-mono text-left">
                      ❌ {onboardError}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 3: SUCCESS */}
              {onboardStep === 3 && onboardDetails && (
                <div className="space-y-5 text-center py-6 animate-fade-in">
                  <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-full flex items-center justify-center mx-auto text-xl">✔️</div>
                  <div>
                    <h3 className="text-base font-bold text-slate-100">Dataset Custom Ingestion Successful!</h3>
                    <p className="text-xs text-slate-400 mt-1">The active mapping configuration was committed and file rows processed in transaction isolation.</p>
                  </div>

                  <div className="max-w-md mx-auto bg-dark-bg/40 border border-dark-border/50 rounded-xl p-4 text-xs text-left space-y-2 font-mono">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Total Rows Ingested:</span>
                      <strong className="text-emerald-400">{onboardDetails.records_parsed !== undefined ? onboardDetails.records_parsed : onboardDetails.records_processed}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Data Routing Classification:</span>
                      <strong className="text-sky-400">{onboardDetails.layer || "Daily Attendance"}</strong>
                    </div>
                    {onboardDetails.files_processed && (
                      <div className="border-t border-dark-border/40 pt-2 space-y-1">
                        {onboardDetails.files_processed.map((f, i) => (
                          <div key={i} className="flex justify-between text-[11px]">
                            <span className="truncate text-slate-400">📄 {f.filename}</span>
                            <span className="text-emerald-400 font-semibold">Success</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => {
                      setOnboardStep(1);
                      setOnboardFile(null);
                      setOnboardDetails(null);
                      setAnalysisResult(null);
                      setOnboardStatus("idle");
                    }}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all hover:scale"
                  >
                    Onboard Another File
                  </button>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 2: VERSIONS LIST */}
          {adminSubTab === "versions" && (
            <div className="p-5 rounded-xl border border-dark-border/80 bg-dark-panel/30 space-y-4 animate-fade-in">
              <div>
                <h3 className="text-base font-bold text-slate-100">Saved Dynamic Schema Mapping Configurations</h3>
                <p className="text-xs text-slate-400 mt-0.5">Toggle between database-driven mapping configurations for ingestion layers.</p>
              </div>

              {savedMappings.length === 0 ? (
                <div className="bg-dark-panel/20 border border-dark-border/40 rounded-xl p-6 text-center text-slate-400 text-xs">
                  No custom mapping versions saved yet. The system is operating on default heuristics.
                </div>
              ) : (
                <div className="overflow-x-auto border border-dark-border/60 rounded-xl bg-dark-bg/40">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-dark-panel border-b border-dark-border text-slate-300 font-bold">
                        <th className="p-3">Version</th>
                        <th className="p-3">Name</th>
                        <th className="p-3">Mapping Classification</th>
                        <th className="p-3">Target Excel Sheet</th>
                        <th className="p-3 text-center">Status</th>
                        <th className="p-3 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-dark-border/40 text-slate-300">
                      {savedMappings.map((m) => (
                        <tr key={m.id} className="hover:bg-dark-panel/40">
                          <td className="p-3 font-mono font-bold text-slate-400">V{m.version}</td>
                          <td className="p-3 font-semibold">{m.name}</td>
                          <td className="p-3 text-slate-400 uppercase text-[10px]">{m.mapping_type.replace("_", " ")}</td>
                          <td className="p-3 text-slate-400">{m.sheet_name || "Auto-detect"}</td>
                          <td className="p-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                              m.is_active 
                                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                : "bg-slate-800 text-slate-500 border border-dark-border"
                            }`}>
                              {m.is_active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <button
                              disabled={m.is_active}
                              onClick={() => handleSetActiveMapping(m.id)}
                              className="bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:pointer-events-none text-slate-300 text-[10px] font-semibold px-2 py-1 rounded-md transition-colors"
                            >
                              Activate
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 3: RESET DATABASE */}
          {adminSubTab === "reset" && (
            <div className="p-5 rounded-xl border border-rose-500/20 bg-rose-950/5 space-y-6 animate-fade-in">
              <div className="border-b border-rose-500/20 pb-3 flex items-start gap-2.5">
                <span className="text-xl">⚠️</span>
                <div className="text-left">
                  <h3 className="text-base font-bold text-slate-100 text-rose-400">Administrative Database Wipe & Reset Console</h3>
                  <p className="text-xs text-rose-300/80 mt-0.5">Destructive operations to purge operational data and restore systems to default states.</p>
                </div>
              </div>

              {resetStatus === "loading" && (
                <div className="p-4 bg-slate-900 border border-dark-border rounded-xl flex items-center justify-center gap-3">
                  <div className="w-5 h-5 border-2 border-rose-500 border-t-transparent rounded-full animate-spin"></div>
                  <span className="text-xs text-rose-400 font-semibold">Executing administrative reset target...</span>
                </div>
              )}

              {resetMessage && (
                <div className={`p-4 rounded-xl border text-xs font-mono text-left ${resetStatus === "success" ? "bg-emerald-950/20 border-emerald-500/20 text-emerald-300" : "bg-rose-950/20 border-rose-500/20 text-rose-300"}`}>
                  {resetStatus === "success" ? "✔️ Success: " : "❌ Error: "}{resetMessage}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-left">
                <div className="border border-dark-border bg-dark-panel/40 p-4 rounded-xl flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-200">Purge Daily Attendance Logs</h4>
                    <p className="text-[10px] text-slate-400 mt-1">Clears all records in Student Attendance Ledgers. Retains student registrations.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("attendance"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-950/40 border border-rose-500/30 text-rose-400 hover:bg-rose-900/20 text-xs font-bold py-1.5 rounded-lg transition-colors"
                  >
                    Purge Attendance
                  </button>
                </div>

                <div className="border border-dark-border bg-dark-panel/40 p-4 rounded-xl flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-200">Purge Student Master Records</h4>
                    <p className="text-[10px] text-slate-400 mt-1">Clears student identities, compliance forms, bank entries, and payouts. Retains mappings.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("student_master"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-950/40 border border-rose-500/30 text-rose-400 hover:bg-rose-900/20 text-xs font-bold py-1.5 rounded-lg transition-colors"
                  >
                    Purge Student Master
                  </button>
                </div>

                <div className="border border-dark-border bg-dark-panel/40 p-4 rounded-xl flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-200">Clear Upload History Log</h4>
                    <p className="text-[10px] text-slate-400 mt-1">Wipes structural upload history audits from index list. File records stay intact.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("upload_history"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-950/40 border border-rose-500/30 text-rose-400 hover:bg-rose-900/20 text-xs font-bold py-1.5 rounded-lg transition-colors"
                  >
                    Clear History Audit
                  </button>
                </div>

                <div className="border border-dark-border bg-dark-panel/40 p-4 rounded-xl flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-200">Clear Exception & Error Logs</h4>
                    <p className="text-[10px] text-slate-400 mt-1">Wipes all logged stacktrace exceptions and system error logs.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("ingestion_logs"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-950/40 border border-rose-500/30 text-rose-400 hover:bg-rose-900/20 text-xs font-bold py-1.5 rounded-lg transition-colors"
                  >
                    Clear System Exception Logs
                  </button>
                </div>

                <div className="border border-dark-border bg-dark-panel/40 p-4 rounded-xl flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-200">Clear Custom Mappings</h4>
                    <p className="text-[10px] text-slate-400 mt-1">Clears saved column mapping configurations. Fallback heuristics will be used.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("dynamic_mappings"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-950/40 border border-rose-500/30 text-rose-400 hover:bg-rose-900/20 text-xs font-bold py-1.5 rounded-lg transition-colors"
                  >
                    Clear Mappings
                  </button>
                </div>

                <div className="border border-dark-border bg-dark-panel/40 p-4 rounded-xl flex flex-col justify-between border-rose-500/40">
                  <div>
                    <h4 className="text-xs font-bold text-rose-400">Total System Wipe (Complete Reset)</h4>
                    <p className="text-[10px] text-rose-300/80 mt-1">Full sanitization wipe. Clears student master, compliance, attendance ledgers, history, logs, and custom mappings.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("total_wipe"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold py-1.5 rounded-lg transition-all hover:scale"
                  >
                    Execute Total Wipe
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* CONFIG PANEL FOR LAYER C */}
          {activeTab === "layerC" && (
            <div className="mb-6 p-4 rounded-xl border border-dark-border/80 bg-dark-panel/30">
              <h4 className="text-sm font-bold text-slate-200 mb-3 flex items-center gap-1.5">
                ⚙️ Ingestion Configuration Settings
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-left">
                <div>
                  <label className="block text-slate-400 text-xs font-semibold mb-1">
                    Ingesting Operator
                  </label>
                  <input
                    type="text"
                    value={uploadUser}
                    onChange={(e) => setUploadUser(e.target.value)}
                    className="w-full bg-dark-bg/60 border border-dark-border/60 text-slate-200 text-xs rounded-lg px-3 py-2 outline-none focus:border-sky-500 transition-colors"
                    placeholder="Enter operator name"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 text-xs font-semibold mb-1">
                    Duplicate Handling Mode
                  </label>
                  <select
                    value={duplicateMode}
                    onChange={(e) => setDuplicateMode(e.target.value)}
                    className="w-full bg-dark-bg/60 border border-dark-border/60 text-slate-200 text-xs rounded-lg px-3 py-2 outline-none focus:border-sky-500 transition-colors"
                  >
                    <option value="update">Overwrite & Update (Override-by-default)</option>
                    <option value="skip">Keep Existing & Skip Duplicates</option>
                  </select>
                </div>
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-slate-400">Error Failure Threshold</span>
                    <span className="text-sky-400 font-bold">{Math.round(threshold * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.0"
                    max="1.0"
                    step="0.05"
                    value={threshold}
                    onChange={(e) => setThreshold(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-dark-bg border border-dark-border/40 rounded-lg appearance-none cursor-pointer accent-sky-500"
                  />
                  <span className="text-[10px] text-slate-500 block mt-0.5 text-left">
                    Reject file if more than {Math.round(threshold * 100)}% rows are invalid.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* DROP-ZONE INTERFACE */}
          <div>
            <div
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-8 text-center transition-all ${
                isDragActive
                  ? "border-brand-400 bg-brand-950/20 glow-emerald"
                  : `border-dark-border bg-dark-panel/40 hover:${currentMeta.border}`
              }`}
            >
              <input
                type="file"
                id="file-sync-upload"
                accept=".xlsx,.xls,.xlsb,.csv"
                multiple={activeTab === "layerC"}
                className="hidden"
                onChange={handleSelectFile}
              />
              
              <svg className={`w-12 h-12 ${currentMeta.text} mx-auto mb-4`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              
              <label htmlFor="file-sync-upload" className="cursor-pointer">
                <span className={`${currentMeta.text} font-semibold hover:underline`}>
                  {activeTab === "layerC" ? "Click to upload files" : "Click to upload file"}
                </span> or drag and drop
                <h4 className="text-slate-200 font-bold text-sm mt-3">{currentMeta.title}</h4>
                <p className="text-xs text-slate-400 mt-1 max-w-xl mx-auto">{currentMeta.desc}</p>
              </label>
              
              {selectedFiles.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 justify-center">
                  {selectedFiles.map((file, idx) => (
                    <div key={idx} className="px-3 py-1.5 bg-dark-card rounded-lg inline-flex items-center gap-2 border border-dark-border text-slate-300 text-xs font-mono">
                      <span>📁 {file.name} ({Math.round(file.size / 1024)} KB)</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* LOG PANEL PROGRESS / ERROR SCREEN */}
            {syncState.status !== "idle" && (
              <div className={`mt-6 rounded-xl p-4 border transition-all ${
                syncState.status === "loading" ? "bg-slate-900/50 border-slate-700/50" :
                syncState.status === "success" ? "bg-emerald-950/20 border-emerald-500/20" :
                "bg-rose-950/20 border-rose-500/20"
              }`}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-semibold text-slate-200">Execution Transactional Ingestion Log:</span>
                  <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${
                    syncState.status === "loading" ? "bg-slate-800 text-slate-300 animate-pulse" :
                    syncState.status === "success" ? "bg-emerald-500/10 text-emerald-400" :
                    "bg-rose-500/10 text-rose-400"
                  }`}>
                    {syncState.status.toUpperCase()}
                  </span>
                </div>
                <p className="text-sm text-slate-300 mb-2">{syncState.progress}</p>
                
                {syncState.data && syncState.status === "success" && (
                  <div className="text-xs space-y-1.5 border-t border-dark-border pt-2 text-slate-400 mt-2 font-mono">
                    <div className="flex justify-between">
                      <span>Workbook Rows Synchronised:</span>
                      <span className="text-brand-400 font-semibold">
                        {syncState.data.records_parsed !== undefined ? syncState.data.records_parsed : syncState.data.records_processed}
                      </span>
                    </div>
                    {syncState.data.files_processed && (
                      <div className="space-y-1.5 mt-2 pl-3 border-l border-slate-700/60 text-slate-400">
                        {syncState.data.files_processed.map((f, i) => (
                          <div key={i} className="flex justify-between text-[11px]">
                            <span className="truncate max-w-[200px] text-slate-300">📄 {f.filename}</span>
                            <span className={`font-semibold ${f.status === "Success" ? "text-emerald-400" : "text-rose-400"}`}>
                              {f.status === "Success" ? `✔️ Synced (${f.records_processed} rows)` : `❌ Failed (${f.reason || "invalid format"})`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex justify-between items-center mt-3">
                      <span>Data Layer Routing:</span>
                      <span className="text-sky-400 font-semibold">{syncState.data.layer || "Daily Attendance Ledger"}</span>
                    </div>
                    {activeTab === "layerC" && (
                      <button
                        onClick={() => setShowSummaryModal(true)}
                        className="mt-3 w-full bg-sky-950/40 border border-sky-500/30 hover:border-sky-400 text-sky-400 text-xs font-semibold py-1.5 rounded-lg transition-all hover:bg-sky-900/20 font-sans"
                      >
                        📊 View Detailed Ingestion Report
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* BOTTOM METRIC & SYSTEM LOG PANELS */}
      <div className="mt-8 pt-8 border-t border-dark-border/60">
        
        {/* Toggle between Ingestion History and Structural Exception Logs */}
        <div className="flex gap-4 mb-4 border-b border-dark-border/40 pb-2">
          <button
            onClick={() => setBottomTab("history")}
            className={`text-sm font-bold pb-2 transition-all border-b-2 ${
              bottomTab === "history" ? "text-sky-400 border-sky-500" : "text-slate-400 border-transparent hover:text-slate-200"
            }`}
          >
            📋 Ingestion History & Audit Log
          </button>
          <button
            onClick={() => setBottomTab("exceptions")}
            className={`text-sm font-bold pb-2 transition-all border-b-2 ${
              bottomTab === "exceptions" ? "text-rose-400 border-rose-500" : "text-slate-400 border-transparent hover:text-slate-200"
            }`}
          >
            ⚠️ Ingestion Error Logs & Tracebacks
          </button>
        </div>

        {/* BOTTOM TAB 1: HISTORY LOGS */}
        {bottomTab === "history" && (
          <div>
            {/* Filter Panel */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">
              <input
                type="text"
                placeholder="Search by filename..."
                value={historyFilenameSearch}
                onChange={(e) => { setHistoryFilenameSearch(e.target.value); setHistoryPage(1); }}
                className="bg-dark-bg/60 border border-dark-border/60 text-slate-200 text-xs rounded-lg px-3 py-2 outline-none focus:border-sky-500"
              />
              <input
                type="text"
                placeholder="Search by operator..."
                value={historyUserSearch}
                onChange={(e) => { setHistoryUserSearch(e.target.value); setHistoryPage(1); }}
                className="bg-dark-bg/60 border border-dark-border/60 text-slate-200 text-xs rounded-lg px-3 py-2 outline-none focus:border-sky-500"
              />
              <select
                value={historyStatusFilter}
                onChange={(e) => { setHistoryStatusFilter(e.target.value); setHistoryPage(1); }}
                className="bg-dark-bg/60 border border-dark-border/60 text-slate-200 text-xs rounded-lg px-3 py-2 outline-none focus:border-sky-500"
              >
                <option value="">All Statuses</option>
                <option value="Success">Success Only</option>
                <option value="Failed">Failed Only</option>
              </select>
              <div className="flex justify-end items-center text-xs text-slate-400">
                Total uploads: <strong className="text-slate-200 ml-1">{historyTotal}</strong>
              </div>
            </div>

            {historyList.length === 0 ? (
              <div className="bg-dark-panel/20 border border-dark-border/40 rounded-xl p-6 text-center text-slate-400 text-xs">
                No attendance upload history recorded matching the filters.
              </div>
            ) : (
              <div className="overflow-x-auto border border-dark-border/60 rounded-xl bg-dark-bg/40 mb-3">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-dark-panel border-b border-dark-border/80 text-slate-300 font-bold">
                      <th className="p-3">Ingestion Timestamp</th>
                      <th className="p-3">Filename</th>
                      <th className="p-3">Operator</th>
                      <th className="p-3 text-center">Processed</th>
                      <th className="p-3 text-center">Inserted</th>
                      <th className="p-3 text-center">Updated</th>
                      <th className="p-3 text-center">Skipped</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-border/40 text-slate-300">
                    {historyList.map((h) => (
                      <tr key={h.id} className="hover:bg-dark-panel/40 transition-colors">
                        <td className="p-3 text-slate-400 font-mono">
                          {new Date(h.upload_timestamp).toLocaleString()}
                        </td>
                        <td className="p-3 font-semibold max-w-[160px] truncate" title={h.filename}>
                          {h.filename}
                        </td>
                        <td className="p-3 text-slate-400">{h.upload_user || "System Admin"}</td>
                        <td className="p-3 text-center font-semibold">{h.rows_processed}</td>
                        <td className="p-3 text-center text-emerald-400 font-semibold">{h.rows_inserted}</td>
                        <td className="p-3 text-center text-blue-400 font-semibold">{h.rows_updated}</td>
                        <td className="p-3 text-center text-amber-400 font-semibold">{h.rows_skipped}</td>
                        <td className="p-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            h.upload_status === "Success" 
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                              : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                          }`}>
                            {h.upload_status}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <button
                            onClick={() => handleViewHistoryDetails(h)}
                            className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-semibold px-2 py-1 rounded-md transition-colors"
                          >
                            👁️ View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Controls */}
            {historyPages > 1 && (
              <div className="flex justify-between items-center px-2 py-1 text-xs text-slate-400">
                <button
                  disabled={historyPage === 1}
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  className="bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-slate-300 px-3 py-1.5 rounded-lg font-semibold transition-colors"
                >
                  ◀ Previous
                </button>
                <span>
                  Page <strong className="text-slate-200">{historyPage}</strong> of <strong className="text-slate-200">{historyPages}</strong>
                </span>
                <button
                  disabled={historyPage === historyPages}
                  onClick={() => setHistoryPage((p) => Math.min(historyPages, p + 1))}
                  className="bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-slate-300 px-3 py-1.5 rounded-lg font-semibold transition-colors"
                >
                  Next ▶
                </button>
              </div>
            )}
          </div>
        )}

        {/* BOTTOM TAB 2: SYSTEM ERROR LOGS */}
        {bottomTab === "exceptions" && (
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">
              <input
                type="text"
                placeholder="Filter error logs by filename..."
                value={logsFilenameFilter}
                onChange={(e) => { setLogsFilenameFilter(e.target.value); setLogsPage(1); }}
                className="bg-dark-bg/60 border border-dark-border/60 text-slate-200 text-xs rounded-lg px-3 py-2 outline-none focus:border-rose-500 col-span-3"
              />
              <div className="flex justify-end items-center text-xs text-slate-400">
                Total structural exceptions: <strong className="text-slate-200 ml-1">{logsTotal}</strong>
              </div>
            </div>

            {ingestionLogs.length === 0 ? (
              <div className="bg-dark-panel/20 border border-dark-border/40 rounded-xl p-6 text-center text-slate-400 text-xs">
                No structural database exceptions logged yet. The ingestion system is operating flawlessly.
              </div>
            ) : (
              <div className="space-y-3 mb-3">
                {ingestionLogs.map((log) => (
                  <div key={log.id} className="border border-rose-500/20 bg-rose-950/10 rounded-xl p-4 transition-all">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <span className="text-xs text-slate-400 font-mono">
                          {new Date(log.timestamp).toLocaleString()}
                        </span>
                        <h4 className="text-sm font-bold text-rose-400 mt-0.5">
                          {log.exception_type} in {log.filename}
                        </h4>
                      </div>
                      <button
                        onClick={() => setExpandedLogId(expandedLogId === log.id ? null : log.id)}
                        className="bg-rose-950/30 hover:bg-rose-900/40 border border-rose-500/30 text-rose-300 text-xs font-semibold px-3 py-1 rounded-lg transition-colors"
                      >
                        {expandedLogId === log.id ? "Collapse" : "Expand Stacktrace"}
                      </button>
                    </div>
                    <p className="text-xs text-slate-200 font-medium bg-slate-900/60 p-2 rounded border border-dark-border/50">
                      Error Message: {log.exception_message}
                    </p>
                    
                    {expandedLogId === log.id && (
                      <div className="mt-3 border-t border-rose-500/20 pt-3">
                        <span className="text-xs font-bold text-slate-300 block mb-1">
                          Full Python Stacktrace:
                        </span>
                        <pre className="bg-slate-900 border border-dark-border p-3 rounded-lg text-[10px] text-rose-300/95 font-mono overflow-auto max-h-64 scrollbar-thin">
                          {log.full_traceback}
                        </pre>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Pagination Controls */}
            {logsPages > 1 && (
              <div className="flex justify-between items-center px-2 py-1 text-xs text-slate-400">
                <button
                  disabled={logsPage === 1}
                  onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
                  className="bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-slate-300 px-3 py-1.5 rounded-lg font-semibold transition-colors"
                >
                  ◀ Previous
                </button>
                <span>
                  Page <strong className="text-slate-200">{logsPage}</strong> of <strong className="text-slate-200">{logsPages}</strong>
                </span>
                <button
                  disabled={logsPage === logsPages}
                  onClick={() => setLogsPage((p) => Math.min(logsPages, p + 1))}
                  className="bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-slate-300 px-3 py-1.5 rounded-lg font-semibold transition-colors"
                >
                  Next ▶
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ==============================================================
          DETAILED INGESTION REPORT SUMMARY MODAL (WITH CAROUSEL)
          ============================================================== */}
      {showSummaryModal && summaryData && summaryData.length > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-dark-bg/85 backdrop-blur-sm p-4 animate-fade-in">
          <div className="glass-panel w-full max-w-2xl rounded-2xl border border-sky-500/30 p-6 shadow-2xl bg-dark-panel flex flex-col justify-between animate-slide-up relative">
            
            {/* Header / Carousel Nav */}
            <div className="flex items-center justify-between border-b border-dark-border pb-3 mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                  📊 Ingestion Summary Report
                </h3>
                <p className="text-xs text-slate-400">
                  Batch upload details ({activeSummaryIndex + 1} of {summaryData.length} files)
                </p>
              </div>
              
              {summaryData.length > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    disabled={activeSummaryIndex === 0}
                    onClick={() => setActiveSummaryIndex(idx => Math.max(0, idx - 1))}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 transition-colors"
                  >
                    ◀ Prev File
                  </button>
                  <button
                    disabled={activeSummaryIndex === summaryData.length - 1}
                    onClick={() => setActiveSummaryIndex(idx => Math.min(summaryData.length - 1, idx + 1))}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 transition-colors"
                  >
                    Next File ▶
                  </button>
                </div>
              )}
            </div>

            {/* Active File Ingestion Stats */}
            {(() => {
              const currentSummary = summaryData[activeSummaryIndex];
              return (
                <div className="space-y-4">
                  <div className="flex justify-between items-center bg-dark-bg/60 p-3 rounded-lg border border-dark-border/40">
                    <span className="text-xs font-semibold text-slate-300 truncate max-w-sm">
                      📄 File Name: {currentSummary.filename}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      currentSummary.status === "Success" 
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                    }`}>
                      {currentSummary.status}
                    </span>
                  </div>

                  {currentSummary.status === "Failed" && currentSummary.reason && (
                    <div className="bg-rose-950/20 border border-rose-500/20 text-rose-300 text-xs p-3 rounded-lg">
                      <strong>Failure Reason:</strong> {currentSummary.reason}
                    </div>
                  )}

                  {/* Grid layout for file metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="bg-slate-900/50 p-2.5 rounded-lg border border-dark-border/50 text-center">
                      <span className="text-[10px] text-slate-400 block mb-1">Rows Read</span>
                      <strong className="text-slate-100 text-sm">{currentSummary.rows_read}</strong>
                    </div>
                    <div className="bg-emerald-950/10 p-2.5 rounded-lg border border-emerald-500/10 text-center">
                      <span className="text-[10px] text-slate-400 block mb-1">Rows Inserted</span>
                      <strong className="text-emerald-400 text-sm">{currentSummary.rows_inserted}</strong>
                    </div>
                    <div className="bg-blue-950/10 p-2.5 rounded-lg border border-blue-500/10 text-center">
                      <span className="text-[10px] text-slate-400 block mb-1">Rows Updated</span>
                      <strong className="text-blue-400 text-sm">{currentSummary.rows_updated}</strong>
                    </div>
                    <div className="bg-amber-950/10 p-2.5 rounded-lg border border-amber-500/10 text-center">
                      <span className="text-[10px] text-slate-400 block mb-1">Rows Skipped</span>
                      <strong className="text-amber-400 text-sm">{currentSummary.rows_skipped}</strong>
                    </div>
                    <div className="bg-slate-900/50 p-2.5 rounded-lg border border-dark-border/50 text-center">
                      <span className="text-[10px] text-slate-400 block mb-1">Duplicate Rows</span>
                      <strong className="text-slate-100 text-sm">{currentSummary.duplicate_rows}</strong>
                    </div>
                  </div>

                  {/* Row validation warning accordion */}
                  <div>
                    <h4 className="text-xs font-bold text-slate-200 mb-2">
                      ⚠️ Row Validation Warnings ({currentSummary.validation_errors ? currentSummary.validation_errors.length : 0})
                    </h4>
                    {(!currentSummary.validation_errors || currentSummary.validation_errors.length === 0) ? (
                      <p className="text-[11px] text-slate-500 bg-slate-900/30 p-2.5 rounded-lg">
                        No validation errors or skip logic warnings triggered in this file.
                      </p>
                    ) : (
                      <div className="bg-dark-bg/60 rounded-xl border border-dark-border/60 p-3 max-h-36 overflow-y-auto space-y-1.5 scrollbar-thin">
                        {currentSummary.validation_errors.map((err, idx) => (
                          <div key={idx} className="text-[10px] text-slate-400 bg-slate-900/50 p-1.5 rounded border border-dark-border/40 font-mono">
                            {err}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 border-t border-dark-border pt-4 mt-6">
              <button
                onClick={() => { setShowSummaryModal(false); setSummaryData(null); }}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
              >
                Close Report
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ==============================================================
          CONFLICT RESOLUTION DIALOG MODAL (HTTP 409 GATES)
          ============================================================== */}
      {conflictData && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-dark-bg/85 backdrop-blur-sm p-4 animate-fade-in">
          <div className="glass-panel w-full max-w-xl rounded-2xl border border-rose-500/30 p-6 shadow-2xl bg-dark-panel flex flex-col justify-between animate-slide-up">
            
            <div>
              <div className="flex items-center gap-3 text-rose-400 border-b border-dark-border pb-3 mb-4">
                <span className="text-2xl">⚠️</span>
                <div>
                  <h3 className="text-lg font-bold text-slate-100">Dual Re-Upload Conflict Intercepted</h3>
                  <p className="text-xs text-rose-400/80">Database transaction safety check blocked synchronization.</p>
                </div>
              </div>

              <p className="text-xs text-slate-300 mb-3">
                The spreadsheet uploaded contains records that are already registered in the relational database.
                Below is a detailed log of conflicting identities identified in the transaction block:
              </p>

              {/* Conflict lists */}
              <div className="bg-dark-bg/60 rounded-xl border border-dark-border/60 p-3 max-h-48 overflow-y-auto mb-5 space-y-2">
                {conflictData.conflicts && conflictData.conflicts.map((con, index) => (
                  <div key={index} className="flex justify-between items-center text-xs border-b border-dark-border/40 pb-1.5 last:border-b-0 last:pb-0">
                    <span className="font-semibold text-slate-200">🎫 {con.ticket_no} - {con.full_name}</span>
                    <span className="text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded text-[10px] font-mono">
                      Metric: {con.quess_batch_no}
                    </span>
                  </div>
                ))}
              </div>

              <div className="bg-dark-card border border-dark-border p-3 rounded-lg text-xs text-slate-400 mb-6">
                <strong>[CANCEL]: Abort Ingestion</strong> – Aborts the entire transaction, leaving the database records completely clean and unchanged.
                <br /><br />
                <strong>[UPSERT / UPDATE]: Override & Update</strong> – Forces a re-upload, updating mutable fields for existing entries while keeping intact their other relational states.
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 border-t border-dark-border pt-4">
              <button
                onClick={handleAbortExecute}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-all hover-scale"
              >
                [CANCEL] Rollback Ingestion
              </button>
              <button
                onClick={handleOverrideExecute}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-600 to-brand-500 hover:from-emerald-500 hover:to-brand-400 text-white text-xs font-bold transition-all shadow-glass-emerald hover-scale"
              >
                [UPSERT/UPDATE] Overwrite Records
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ==============================================================
          RESET CONFIRMATION DIALOG MODAL
          ============================================================== */}
      {showResetConfirmModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-dark-bg/90 backdrop-blur-md p-4 animate-fade-in">
          <div className="glass-panel w-full max-w-md rounded-2xl border border-rose-500/50 p-6 shadow-2xl bg-dark-panel flex flex-col justify-between">
            <div className="text-center space-y-4">
              <span className="text-4xl block">🚨</span>
              <h3 className="text-lg font-bold text-slate-100 text-rose-400">Confirm Destructive Reset Operation</h3>
              <p className="text-xs text-slate-300">
                You are about to wipe target <strong>'{selectedResetTarget.replace("_", " ")}'</strong>. This operation is permanent, ACID-compliant, and cannot be undone. All active transactions will be committed after the purge.
              </p>
              <div className="p-3 bg-rose-950/20 border border-rose-500/20 rounded-lg text-[11px] text-rose-300 font-mono">
                Wipe Target: {selectedResetTarget.toUpperCase()}
              </div>
            </div>
            
            <div className="flex items-center justify-center gap-3 mt-6 pt-4 border-t border-dark-border/40">
              <button
                onClick={() => { setShowResetConfirmModal(false); setSelectedResetTarget(""); }}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-all"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowResetConfirmModal(false);
                  handleResetSystem(selectedResetTarget);
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all"
              >
                Yes, Purge Target
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
