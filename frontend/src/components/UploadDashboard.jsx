import React, { useState, useEffect } from "react";

export default function UploadDashboard({ onUploadSuccess }) {
  const [activeTab, setActiveTab] = useState("layerA"); // 'layerA', 'layerB'
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isDragActive, setIsDragActive] = useState(false);
  const [syncState, setSyncState] = useState({ status: "idle", progress: "", data: null });

  // PNPC ingestion operator configuration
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
          duplicate_mode: duplicateMode,
          upload_user: uploadUser
        });
        ingestUrl = `${API_BASE}/sync/upload?${params.toString()}`;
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
      const singleFile = [files[0]];
      setSelectedFiles(singleFile);
      triggerSync(singleFile, activeTab, true);
    }
  };

  const handleSelectFile = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      const singleFile = [files[0]];
      setSelectedFiles(singleFile);
      triggerSync(singleFile, activeTab, true);
    }
  };

  const triggerSync = async (files, layerType, isOverride = false) => {
    setSyncState({ status: "loading", progress: "Syncing spreadsheet records...", data: null });
    setConflictData(null);
    setCurrentFilesContext(files);

    const formData = new FormData();
    formData.append("file", files[0]);

    // Apply governance parameters symmetrically across both layers
    const params = new URLSearchParams({
      override: isOverride.toString(),
      duplicate_mode: duplicateMode,
      upload_user: uploadUser
    });
    const url = `${API_BASE}/sync/upload?${params.toString()}`;

    try {
      const response = await fetch(url, {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (response.ok) {
        setSyncState({
          status: "success",
          progress: layerType === "layerA"
            ? `✅ Master PCU File processed successfully! (Committed/Updated: ${data.records_parsed}, Skipped older rows: ${data.records_skipped || 0})`
            : "Source Layer B: DAILY PNPC FILE attendance records ingested successfully!",
          data: data,
        });
        setSelectedFiles([]);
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
      title: "Source Layer A: MASTER PCU FILE",
      desc: "Upload the unified PCU master registry workbook containing student identity, demographics, qualification grades, batch assignments, DOJ, DOE, DOA, emergency contacts, compliance flags, financial handshakes, and MOR telemetry columns.",
      download: `${API_BASE}/samples/download/layerA`,
      color: "blue",
      border: "border-blue-200",
      text: "text-blue-600",
      badges: ["Ticket No", "Full Name", "Batch", "DOJ/DOE/DOA", "Academic Grades", "Bank Details", "Aadhar/PAN", "MOR Status"]
    },
    layerB: {
      title: "Source Layer B: DAILY PNPC FILE",
      desc: "Upload the daily PNPC attendance export (.xlsx, .xls, .xlsb, .csv). Validated fields: Per No (required key), Attendance Date, Shift, In/Out Time, PSA, Cost Centre, Access Control Group, and Active/Inactive MOR status columns.",
      download: `${API_BASE}/samples/download/layerB`,
      color: "blue",
      border: "border-blue-200",
      text: "text-blue-600",
      badges: ["Per No", "Date", "Shift", "In/Out Time", "PSA/Cost Centre", "Access Group", "Work Status"]
    }
  };

  const currentMeta = layerMeta[activeTab] || {
    title: "Admin Tools",
    desc: "Manage custom spreadsheets mappings and reset data",
    color: "blue",
    border: "border-blue-200",
    text: "text-blue-600"
  };

  return (
    <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-sm mb-8 animate-slide-up relative text-slate-800">
      
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <span className="w-3 h-3 bg-blue-600 rounded-full animate-pulse-slow"></span>
            ERP Data Ingestion Gateway
          </h2>
          <p className="text-slate-500 text-sm mt-1">Ingest operational spreadsheets to permanently sync registration ledgers.</p>
        </div>
        
        {/* Toggle to Admin Panel */}
        <div className="mt-4 sm:mt-0">
          <button
            onClick={() => setActiveTab(activeTab === "adminControls" ? "layerA" : "adminControls")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
              activeTab === "adminControls" 
                ? "bg-slate-100 text-slate-700 border-slate-300"
                : "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
            }`}
          >
            {activeTab === "adminControls" ? "⚙️ Ingestion Gateway" : "🛠️ Administrative Controls"}
          </button>
        </div>
      </div>

      {/* CORE LAYER TABS */}
      <div className="flex border-b border-slate-200 mb-6 overflow-x-auto scrollbar-none">
        <button
          onClick={() => { setActiveTab("layerA"); setConflictData(null); setSyncState({ status: "idle" }); }}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-all ${
            activeTab === "layerA" ? "border-blue-600 text-blue-600 font-bold" : "border-transparent text-slate-400 hover:text-slate-600"
          }`}
        >
          Source Layer A: MASTER PCU FILE
        </button>
        <button
          onClick={() => { setActiveTab("layerB"); setConflictData(null); setSyncState({ status: "idle" }); }}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-all ${
            activeTab === "layerB" ? "border-blue-600 text-blue-600 font-bold" : "border-transparent text-slate-400 hover:text-slate-600"
          }`}
        >
          Source Layer B: DAILY PNPC FILE
        </button>
      </div>

      {activeTab === "adminControls" ? (
        <div className="space-y-6">
          {/* Admin Subtabs */}
          <div className="flex gap-2 p-1 bg-[#F8FAFC] border border-slate-200 rounded-xl max-w-md">
            <button
              onClick={() => setAdminSubTab("onboard")}
              className={`flex-1 py-2 px-3 text-xs font-bold rounded-lg transition-all ${
                adminSubTab === "onboard" ? "bg-blue-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              }`}
            >
              Onboard Custom Sheet
            </button>
            <button
              onClick={() => setAdminSubTab("versions")}
              className={`flex-1 py-2 px-3 text-xs font-bold rounded-lg transition-all ${
                adminSubTab === "versions" ? "bg-blue-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              }`}
            >
              Mapping Versions
            </button>
            <button
              onClick={() => setAdminSubTab("reset")}
              className={`flex-1 py-2 px-3 text-xs font-bold rounded-lg transition-all ${
                adminSubTab === "reset" ? "bg-rose-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              }`}
            >
              ⚠️ System Data Purge
            </button>
          </div>

          {/* SUBTAB 1: ONBOARDING STEPPER */}
          {adminSubTab === "onboard" && (
            <div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-sm space-y-6 animate-fade-in text-slate-800">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-800">Schema-Agnostic File Onboarding Stepper</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Map custom column structures to the relational ERP registry database.</p>
                </div>
                
                {/* Visual Step indicators */}
                <div className="flex items-center gap-1.5">
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${onboardStep >= 1 ? "bg-blue-600 text-white animate-pulse" : "bg-slate-200 text-slate-500"}`}>1</span>
                  <span className="w-4 h-0.5 bg-slate-200"></span>
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${onboardStep >= 2 ? "bg-blue-600 text-white animate-pulse" : "bg-slate-200 text-slate-500"}`}>2</span>
                  <span className="w-4 h-0.5 bg-slate-200"></span>
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${onboardStep >= 3 ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-500"}`}>3</span>
                </div>
              </div>

              {onboardStep === 1 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
                    <div 
                      onClick={() => setOnboardMappingType("student_master")}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${onboardMappingType === "student_master" ? "border-blue-600 bg-blue-50/30 text-blue-700" : "border-slate-200 bg-white hover:border-slate-300 text-slate-600"}`}
                    >
                      <h4 className="font-bold text-sm">👤 Student Profiles (Layer A)</h4>
                      <p className="text-[11px] opacity-90 mt-1">Map demographics, batching codes, qualification, and bank handshakes.</p>
                    </div>
                    <div 
                      onClick={() => setOnboardMappingType("attendance")}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${onboardMappingType === "attendance" ? "border-blue-600 bg-blue-50/30 text-blue-700" : "border-slate-200 bg-white hover:border-slate-300 text-slate-600"}`}
                    >
                      <h4 className="font-bold text-sm">📅 Daily Attendance Records (Layer B)</h4>
                      <p className="text-[11px] opacity-90 mt-1">Map daily timestamps, grades, status indicators, and cost centres.</p>
                    </div>
                  </div>

                  <div className="border border-slate-200 bg-[#F8FAFC] p-6 rounded-xl flex flex-col items-center justify-center text-center hover:border-blue-500 cursor-pointer">
                    <input
                      type="file"
                      id="onboard-file-file"
                      accept=".xlsx,.xls,.xlsb,.csv"
                      multiple={true}
                      className="hidden"
                      onChange={(e) => {
                         if (e.target.files && e.target.files.length > 0) {
                          handleAnalyzeFiles(Array.from(e.target.files));
                        }
                      }}
                    />
                    <label htmlFor="onboard-file-file" className="cursor-pointer flex flex-col items-center">
                      <span className="text-3xl mb-2">📥</span>
                      <span className="text-xs font-semibold text-blue-600 hover:underline">Click to import custom template</span>
                      <span className="text-[10px] text-slate-500 mt-1">Accepts Excel & CSV formats</span>
                    </label>
                  </div>

                  {onboardStatus === "analyzing" && (
                    <div className="text-xs text-slate-500 animate-pulse text-center">
                      Parsing spreadsheet headers and auditing structural attributes...
                    </div>
                  )}

                  {onboardError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold text-left">
                      {onboardError}
                    </div>
                  )}
                </div>
              )}

              {onboardStep === 2 && analysisResult && (
                <div className="space-y-6 text-left">
                  <div className="p-3 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-medium">
                    <strong>Spreadsheet parsed successfully!</strong> We detected <strong>{analysisResult.columns.length} columns</strong>. Below are our suggested mapping connections. Please verify and customize.
                  </div>

                  <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide border-b border-slate-200 pb-1.5">Configure Target Database Fields</h4>
                    <div className="grid grid-cols-1 gap-2.5">
                      {getTargetFieldsForType(onboardMappingType).map(field => {
                        const isRequired = field === "per_no" || (onboardMappingType === "attendance" && (field === "date" || field === "status"));
                        return (
                          <div key={field} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 bg-[#F8FAFC] border border-slate-200 rounded-lg">
                            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                              {getFieldLabel(field)}
                              {isRequired && <span className="text-rose-500 text-[10px] font-bold" title="Required">*Required</span>}
                            </span>
                            <select
                              value={userMappings[field] || ""}
                              onChange={(e) => {
                                setUserMappings(prev => ({ ...prev, [field]: e.target.value }));
                              }}
                              className="bg-white border border-slate-200 text-slate-800 text-xs rounded-lg px-2 py-1 outline-none focus:border-blue-500 w-full sm:w-[220px]"
                            >
                              <option value="">-- Do Not Import / Leave Blank --</option>
                              {analysisResult.columns.map(c => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide border-b border-slate-200 pb-1.5">File Row Data Preview (First 5 Rows)</h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-xl bg-[#F8FAFC]">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                            {analysisResult.columns.map(c => (
                              <th key={c} className="p-2.5 whitespace-nowrap">{c}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {analysisResult.preview.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-100/50 border-b border-slate-100 animate-fade-in">
                              {analysisResult.columns.map(c => (
                                <td key={c} className="p-2.5 whitespace-nowrap text-slate-600 font-mono text-[10px]">{String(row[c] !== undefined ? row[c] : "")}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="border-t border-slate-200 pt-4 flex flex-col sm:flex-row gap-4 justify-between items-end">
                    <div className="w-full sm:w-1/2 space-y-3">
                      <div>
                        <label className="block text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-1">Mapping Configuration Name</label>
                        <input
                          type="text"
                          value={mappingName}
                          onChange={(e) => setMappingName(e.target.value)}
                          className="w-full bg-[#F8FAFC] border border-slate-200 text-slate-800 rounded-xl px-3 py-2 outline-none focus:border-blue-500 font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-1">Worksheet Name (Optional)</label>
                        <input
                          type="text"
                          value={mappingSheetName}
                          onChange={(e) => setMappingSheetName(e.target.value)}
                          className="w-full bg-[#F8FAFC] border border-slate-200 text-slate-800 rounded-xl px-3 py-2 outline-none focus:border-blue-500 font-medium"
                          placeholder="Leaves empty to auto-detect first sheet"
                        />
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => setOnboardStep(1)}
                        className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                      >
                        Back
                      </button>
                      <button
                        onClick={handleSaveAndIngest}
                        disabled={onboardStatus === "saving" || onboardStatus === "ingesting"}
                        className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-sm"
                      >
                        {onboardStatus === "saving" ? "Saving Mapping..." : onboardStatus === "ingesting" ? "Ingesting Data..." : "Save Mapping & Sync"}
                      </button>
                    </div>
                  </div>

                  {onboardError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                      {onboardError}
                    </div>
                  )}
                </div>
              )}

              {onboardStep === 3 && onboardDetails && (
                <div className="text-center space-y-4 max-w-md mx-auto py-6">
                  <div className="w-12 h-12 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full flex items-center justify-center mx-auto text-xl font-bold">✔️</div>
                  <div>
                    <h3 className="text-base font-bold text-slate-800">Dataset Custom Ingestion Successful!</h3>
                    <p className="text-xs text-slate-500 mt-1">Your schema mapping has been saved and the workbook synced successfully.</p>
                  </div>

                  <div className="max-w-md mx-auto bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 text-xs text-left space-y-2 font-mono text-slate-700">
                    <div className="flex justify-between">
                      <span>Rows Synchronised:</span>
                      <strong className="text-slate-800">{onboardDetails.records_parsed !== undefined ? onboardDetails.records_parsed : onboardDetails.records_processed}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Target Table Mode:</span>
                      <strong className="text-slate-800 uppercase">{onboardMappingType.replace("_", " ")}</strong>
                    </div>
                    <div className="border-t border-slate-200 pt-2 space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span>Validation Audits:</span>
                        <span className="text-emerald-700 font-semibold">Success</span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setOnboardStep(1);
                      setOnboardFile(null);
                      setOnboardDetails(null);
                      setAnalysisResult(null);
                      setOnboardStatus("idle");
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all hover-scale"
                  >
                    Onboard Another File
                  </button>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 2: VERSION LIST */}
          {adminSubTab === "versions" && (
            <div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-sm space-y-4 animate-fade-in text-slate-800">
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <h3 className="text-base font-bold text-slate-800">Custom Mapping Registry</h3>
                <span className="text-xs text-slate-500">Total active schemas: {savedMappings.length}</span>
              </div>

              {savedMappings.length === 0 ? (
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-6 text-center text-slate-400 text-xs">
                  No custom configurations registered. Using default master template.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-sm">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                        <th className="p-3">Version</th>
                        <th className="p-3">Configuration Name</th>
                        <th className="p-3">Schema Target</th>
                        <th className="p-3">Sheet Name</th>
                        <th className="p-3 text-center">Status</th>
                        <th className="p-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-700">
                      {savedMappings.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50 text-slate-700 border-b border-slate-100">
                          <td className="p-3 font-mono font-bold text-slate-400">V{m.version}</td>
                          <td className="p-3 font-semibold">{m.name}</td>
                          <td className="p-3 text-slate-500 uppercase text-[10px]">{m.mapping_type.replace("_", " ")}</td>
                          <td className="p-3 text-slate-500">{m.sheet_name || "Auto-detect"}</td>
                          <td className="p-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                              m.is_active 
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold"
                                : "bg-slate-100 text-slate-500 border border-slate-200"
                            }`}>
                              {m.is_active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <button
                              disabled={m.is_active}
                              onClick={() => handleSetActiveMapping(m.id)}
                              className="px-2.5 py-1 rounded text-[10px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-40 transition-colors"
                            >
                              Set Active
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

          {/* SUBTAB 3: DESTRUCTIVE SYSTEM RESET */}
          {adminSubTab === "reset" && (
            <div className="bg-white border border-rose-200 p-5 rounded-2xl shadow-sm space-y-6 animate-fade-in text-slate-800">
              <div className="border-b border-slate-200 pb-2">
                <h3 className="text-base font-bold text-rose-600">🚨 Critical System Purge Actions</h3>
                <p className="text-xs text-slate-500">Destructive, non-reversible operations to wipe relational database tables.</p>
              </div>

              {resetStatus !== "idle" && (
                <div className={`p-4 rounded-xl border text-xs font-mono text-left ${resetStatus === "success" ? "bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium" : "bg-rose-50 border border-rose-200 text-rose-800 font-medium"}`}>
                  {resetStatus === "success" ? "✔️ Success: " : "❌ Error: "}{resetMessage}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {/* Reset Option 1: Attendance Ledger */}
                <div className="border border-slate-200 bg-white p-4 rounded-xl flex flex-col justify-between shadow-sm">
                  <div>
                    <h4 className="text-xs font-bold text-slate-700">Wipe Attendance Records</h4>
                    <p className="text-[10px] text-slate-500 mt-1">Purges all Daily attendance records, timesheet logs, and sync histories.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("attendance"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold py-1.5 rounded-lg transition-all hover-scale"
                  >
                    Wipe Attendance Only
                  </button>
                </div>

                {/* Reset Option 2: Student Master */}
                <div className="border border-slate-200 bg-white p-4 rounded-xl flex flex-col justify-between shadow-sm">
                  <div>
                    <h4 className="text-xs font-bold text-slate-700">Wipe Student Master Profiles</h4>
                    <p className="text-[10px] text-slate-500 mt-1">Purges all student records, registration tables, and compliance items.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("students"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold py-1.5 rounded-lg transition-all hover-scale"
                  >
                    Wipe Students Only
                  </button>
                </div>

                {/* Reset Option 3: Custom Mappings */}
                <div className="border border-slate-200 bg-white p-4 rounded-xl flex flex-col justify-between shadow-sm">
                  <div>
                    <h4 className="text-xs font-bold text-slate-700">Purge Custom Schema Mappings</h4>
                    <p className="text-[10px] text-slate-500 mt-1">Deletes all saved Excel mapping configuration templates.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("mappings"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold py-1.5 rounded-lg transition-all hover-scale"
                  >
                    Clear Mappings Only
                  </button>
                </div>

                {/* Reset Option 4: Ingestion History Logs */}
                <div className="border border-slate-200 bg-white p-4 rounded-xl flex flex-col justify-between shadow-sm">
                  <div>
                    <h4 className="text-xs font-bold text-slate-700">Wipe Audit Upload History</h4>
                    <p className="text-[10px] text-slate-500 mt-1">Wipes transaction summaries, audit lists, and error logs.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("history"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold py-1.5 rounded-lg transition-all hover-scale"
                  >
                    Purge History Logs Only
                  </button>
                </div>

                {/* Reset Option 5: Complete System Reset */}
                <div className="border border-rose-200 bg-white p-4 rounded-xl flex flex-col justify-between shadow-sm border-rose-500/40">
                  <div>
                    <h4 className="text-xs font-bold text-rose-600">Total System Wipe (Complete Reset)</h4>
                    <p className="text-[10px] text-slate-500 mt-1">Full sanitization wipe. Clears student master, compliance, attendance ledgers, history, logs, and custom mappings.</p>
                  </div>
                  <button 
                    onClick={() => { setSelectedResetTarget("total_wipe"); setShowResetConfirmModal(true); }}
                    className="mt-3 w-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold py-1.5 rounded-lg transition-all hover-scale"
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
          {/* Pipeline Governance & Ingestion Settings */}
          {(activeTab === "layerA" || activeTab === "layerB") && (
            <div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-sm mb-6 text-slate-800">
              <h4 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-1.5">
                ⚙️ Ingestion Configuration Settings
                <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full border font-bold bg-blue-50 border-blue-200 text-blue-700">Zero-Tolerance Mode Active</span>
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                <div>
                  <label className="block text-slate-500 text-xs font-semibold mb-1">Ingesting Operator</label>
                  <input
                    type="text"
                    value={uploadUser}
                    onChange={(e) => setUploadUser(e.target.value)}
                    className="w-full bg-[#F8FAFC] border border-slate-200 text-slate-800 rounded-xl px-3 py-2 outline-none focus:border-blue-500 font-medium transition-colors"
                    placeholder="Enter operator name"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 text-xs font-semibold mb-1">Duplicate Handling Mode</label>
                  <select
                    value={duplicateMode}
                    onChange={(e) => setDuplicateMode(e.target.value)}
                    className="w-full bg-[#F8FAFC] border border-slate-200 text-slate-800 rounded-xl px-3 py-2 outline-none focus:border-blue-500 font-medium transition-colors"
                  >
                    <option value="update">🔄 Overwrite & Update Older Records</option>
                    <option value="skip">⏭️ Keep Existing & Skip Duplicates</option>
                  </select>
                </div>
              </div>
              <p className="text-[10px] text-slate-500 mt-3">
                ⚠️ This pipeline enforces <strong className="text-blue-600">100% row validity</strong>. Any single invalid row will abort the entire transaction and rollback the upload.
              </p>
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
                  ? "border-blue-500 bg-blue-50/50 glow-emerald"
                  : "border-slate-200 bg-[#F8FAFC] hover:border-blue-500"
              }`}
            >
              <input
                type="file"
                id="file-sync-upload"
                accept=".xlsx,.xls,.xlsb,.csv"
                multiple={true}
                className="hidden"
                onChange={handleSelectFile}
              />
              
              <svg className={`w-12 h-12 ${currentMeta.text} mx-auto mb-4`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              
              <label htmlFor="file-sync-upload" className="cursor-pointer">
                <span className={`${currentMeta.text} font-semibold hover:underline`}>
                  Click to upload file
                </span> or drag and drop
                <h4 className="text-slate-700 font-bold text-sm mt-3">{currentMeta.title}</h4>
                <p className="text-xs text-slate-500 mt-1 max-w-xl mx-auto">{currentMeta.desc}</p>
                {currentMeta.badges && (
                  <div className="flex flex-wrap gap-1.5 justify-center mt-3">
                    {currentMeta.badges.map((b) => (
                      <span key={b} className="text-[10px] px-2 py-0.5 rounded-full border font-semibold bg-blue-50 border-blue-200 text-blue-700">{b}</span>
                    ))}
                  </div>
                )}
              </label>
              
              {selectedFiles.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 justify-center">
                  {selectedFiles.map((file, idx) => (
                    <div key={idx} className="px-3 py-1.5 bg-white rounded-lg inline-flex items-center gap-2 border border-slate-200 text-slate-700 text-xs font-mono">
                      <span>📁 {file.name} ({Math.round(file.size / 1024)} KB)</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* LOG PANEL PROGRESS / ERROR SCREEN */}
            {syncState.status !== "idle" && (
              <div className={`mt-6 rounded-xl p-4 border transition-all ${
                syncState.status === "loading" ? "bg-slate-50 border-slate-200" :
                syncState.status === "success" ? "bg-emerald-50 border-emerald-200 text-emerald-800" :
                "bg-rose-50 border-rose-200 text-rose-800"
              }`}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-semibold text-slate-800">Execution Transactional Ingestion Log:</span>
                  <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${
                    syncState.status === "loading" ? "bg-slate-200 text-slate-700 animate-pulse" :
                    syncState.status === "success" ? "bg-emerald-100 text-emerald-800 border border-emerald-300" :
                    "bg-rose-100 text-rose-800 border border-rose-300"
                  }`}>
                    {syncState.status.toUpperCase()}
                  </span>
                </div>
                <p className="text-sm text-slate-700 mb-2">{syncState.progress}</p>
                
                {syncState.data && syncState.status === "success" && (
                  <div className="text-xs space-y-1.5 border-t border-slate-200 pt-2 text-slate-600 mt-2 font-mono">
                    <div className="flex justify-between">
                      <span>Workbook Rows Synchronised:</span>
                      <span className="text-blue-600 font-semibold">
                        {syncState.data.records_parsed !== undefined ? syncState.data.records_parsed : syncState.data.records_processed}
                      </span>
                    </div>
                    {syncState.data.files_processed && (
                      <div className="space-y-1.5 mt-2 pl-3 border-l border-slate-200 text-slate-500">
                        {syncState.data.files_processed.map((f, i) => (
                          <div key={i} className="flex justify-between text-[11px]">
                            <span className="truncate max-w-[200px] text-slate-700">📄 {f.filename}</span>
                            <span className={`font-semibold ${f.status === "Success" ? "text-emerald-700" : "text-rose-700"}`}>
                              {f.status === "Success" ? `✔️ Synced (${f.records_processed} rows)` : `❌ Failed (${f.reason || "invalid format"})`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex justify-between items-center mt-3">
                      <span>Data Layer Routing:</span>
                      <span className="text-blue-600 font-semibold">{syncState.data.layer || "Daily Attendance Ledger"}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* BOTTOM METRIC & SYSTEM LOG PANELS */}
      <div className="mt-8 pt-8 border-t border-slate-200">
        
        {/* Toggle between Ingestion History and Structural Exception Logs */}
        <div className="flex gap-4 mb-4 border-b border-slate-200 pb-2">
          <button
            onClick={() => setBottomTab("history")}
            className={`text-sm font-bold pb-2 transition-all border-b-2 ${
              bottomTab === "history" ? "text-blue-600 border-blue-600" : "text-slate-400 border-transparent hover:text-slate-600"
            }`}
          >
            Ingestion History & Audit Log
          </button>
          <button
            onClick={() => setBottomTab("exceptions")}
            className={`text-sm font-bold pb-2 transition-all border-b-2 ${
              bottomTab === "exceptions" ? "text-rose-600 border-rose-600" : "text-slate-400 border-transparent hover:text-slate-600"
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
                className="bg-[#F8FAFC] border border-slate-200 text-slate-800 rounded-xl px-3 py-2 outline-none focus:border-blue-500 font-medium"
              />
              <input
                type="text"
                placeholder="Search by operator..."
                value={historyUserSearch}
                onChange={(e) => { setHistoryUserSearch(e.target.value); setHistoryPage(1); }}
                className="bg-[#F8FAFC] border border-slate-200 text-slate-800 rounded-xl px-3 py-2 outline-none focus:border-blue-500 font-medium"
              />
              <select
                value={historyStatusFilter}
                onChange={(e) => { setHistoryStatusFilter(e.target.value); setHistoryPage(1); }}
                className="bg-[#F8FAFC] border border-slate-200 text-slate-800 rounded-xl px-3 py-2 outline-none focus:border-blue-500 font-medium"
              >
                <option value="">All Statuses</option>
                <option value="Success">Success Only</option>
                <option value="Failed">Failed Only</option>
              </select>
              <div className="flex justify-end items-center text-xs text-slate-500">
                Total uploads: <strong className="text-slate-700 ml-1">{historyTotal}</strong>
              </div>
            </div>

            {historyList.length === 0 ? (
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-6 text-center text-slate-500 text-xs">
                No attendance upload history recorded matching the filters.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-sm mb-3">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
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
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {historyList.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50 transition-colors border-b border-slate-100 text-slate-700">
                        <td className="p-3 text-slate-500 font-mono">
                          {new Date(h.upload_timestamp).toLocaleString()}
                        </td>
                        <td className="p-3 font-semibold max-w-[160px] truncate" title={h.filename}>
                          {h.filename}
                        </td>
                        <td className="p-3 text-slate-500">{h.upload_user || "System Admin"}</td>
                        <td className="p-3 text-center font-semibold">{h.rows_processed}</td>
                        <td className="p-3 text-center text-emerald-700 font-semibold">{h.rows_inserted}</td>
                        <td className="p-3 text-center text-blue-700 font-semibold">{h.rows_updated}</td>
                        <td className="p-3 text-center text-amber-700 font-semibold">{h.rows_skipped}</td>
                        <td className="p-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            h.upload_status === "Success" 
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold"
                              : "bg-rose-50 text-rose-700 border border-rose-200 font-bold"
                          }`}>
                            {h.upload_status}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <button
                            onClick={() => handleViewHistoryDetails(h)}
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold px-2 py-1 rounded-md transition-colors border border-slate-200"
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
              <div className="flex justify-between items-center px-2 py-1 text-xs text-slate-500">
                <button
                  disabled={historyPage === 1}
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  className="bg-slate-100 hover:bg-slate-200 disabled:opacity-45 text-slate-600 border border-slate-200 px-3 py-1.5 rounded-lg font-semibold transition-colors"
                >
                  ◀ Previous
                </button>
                <span>
                  Page <strong className="text-slate-700">{historyPage}</strong> of <strong className="text-slate-700">{historyPages}</strong>
                </span>
                <button
                  disabled={historyPage === historyPages}
                  onClick={() => setHistoryPage((p) => Math.min(historyPages, p + 1))}
                  className="bg-slate-100 hover:bg-slate-200 disabled:opacity-45 text-slate-600 border border-slate-200 px-3 py-1.5 rounded-lg font-semibold transition-colors"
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
                className="bg-[#F8FAFC] border border-slate-200 text-slate-800 rounded-xl px-3 py-2 outline-none focus:border-blue-500 font-medium col-span-3"
              />
              <div className="flex justify-end items-center text-xs text-slate-500">
                Total structural exceptions: <strong className="text-slate-700 ml-1">{logsTotal}</strong>
              </div>
            </div>

            {ingestionLogs.length === 0 ? (
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-6 text-center text-slate-500 text-xs">
                No structural database exceptions logged yet. The ingestion system is operating flawlessly.
              </div>
            ) : (
              <div className="space-y-3 mb-3">
                {ingestionLogs.map((log) => (
                  <div key={log.id} className="border border-rose-200 bg-rose-50/30 rounded-xl p-4 transition-all text-slate-800">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <span className="text-xs text-slate-500 font-mono">
                          {new Date(log.timestamp).toLocaleString()}
                        </span>
                        <h4 className="text-sm font-bold text-rose-700 mt-0.5">
                          {log.exception_type} in {log.filename}
                        </h4>
                      </div>
                      <button
                        onClick={() => setExpandedLogId(expandedLogId === log.id ? null : log.id)}
                        className="bg-rose-100 hover:bg-rose-200 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-1 rounded-lg transition-colors"
                      >
                        {expandedLogId === log.id ? "Collapse" : "Expand Stacktrace"}
                      </button>
                    </div>
                    <p className="text-xs text-rose-800 font-medium bg-rose-50/50 p-2 rounded border border-rose-200">
                      Error Message: {log.exception_message}
                    </p>
                    
                    {expandedLogId === log.id && (
                      <div className="mt-3 border-t border-rose-200 pt-3">
                        <span className="text-xs font-bold text-slate-700 block mb-1">
                          Full Python Stacktrace:
                        </span>
                        <pre className="bg-[#F8FAFC] border border-slate-200 p-3 rounded-lg text-[10px] text-rose-800 font-mono overflow-auto max-h-64 scrollbar-thin">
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
              <div className="flex justify-between items-center px-2 py-1 text-xs text-slate-500">
                <button
                  disabled={logsPage === 1}
                  onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
                  className="bg-slate-100 hover:bg-slate-200 disabled:opacity-45 text-slate-600 border border-slate-200 px-3 py-1.5 rounded-lg font-semibold transition-colors"
                >
                  ◀ Previous
                </button>
                <span>
                  Page <strong className="text-slate-700">{logsPage}</strong> of <strong className="text-slate-700">{logsPages}</strong>
                </span>
                <button
                  disabled={logsPage === logsPages}
                  onClick={() => setLogsPage((p) => Math.min(logsPages, p + 1))}
                  className="bg-slate-100 hover:bg-slate-200 disabled:opacity-45 text-slate-600 border border-slate-200 px-3 py-1.5 rounded-lg font-semibold transition-colors"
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
          ============================================================= */}
      {showSummaryModal && summaryData && summaryData.length > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 w-full max-w-2xl rounded-2xl p-6 shadow-2xl flex flex-col justify-between animate-slide-up relative text-slate-800">
            
            {/* Header / Carousel Nav */}
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                   Ingestion Summary Report
                </h3>
                <p className="text-xs text-slate-500">
                  Batch upload details ({activeSummaryIndex + 1} of {summaryData.length} files)
                </p>
              </div>
              
              {summaryData.length > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    disabled={activeSummaryIndex === 0}
                    onClick={() => setActiveSummaryIndex(idx => Math.max(0, idx - 1))}
                    className="p-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 transition-colors border border-slate-200"
                  >
                    ◀ Prev File
                  </button>
                  <button
                    disabled={activeSummaryIndex === summaryData.length - 1}
                    onClick={() => setActiveSummaryIndex(idx => Math.min(summaryData.length - 1, idx + 1))}
                    className="p-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 transition-colors border border-slate-200"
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
                  <div className="flex justify-between items-center bg-[#F8FAFC] p-3 rounded-lg border border-slate-200">
                    <span className="text-xs font-semibold text-slate-700 truncate max-w-sm">
                      📄 File Name: {currentSummary.filename}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      currentSummary.status === "Success" 
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold"
                        : "bg-rose-50 text-rose-700 border border-rose-200 font-bold"
                    }`}>
                      {currentSummary.status}
                    </span>
                  </div>

                  {currentSummary.status === "Failed" && currentSummary.reason && (
                    <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs p-3 rounded-lg">
                      <strong>Failure Reason:</strong> {currentSummary.reason}
                    </div>
                  )}

                  {/* Grid layout for file metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="bg-[#F8FAFC] p-2.5 rounded-lg border border-slate-200 text-center">
                      <span className="text-[10px] text-slate-500 block mb-1">Rows Read</span>
                      <strong className="text-slate-800 text-sm">{currentSummary.rows_read}</strong>
                    </div>
                    <div className="bg-emerald-50 p-2.5 rounded-lg border border-emerald-200 text-center text-emerald-800">
                      <span className="text-[10px] text-slate-600 block mb-1">Rows Inserted</span>
                      <strong className="text-emerald-700 text-sm font-bold">{currentSummary.rows_inserted}</strong>
                    </div>
                    <div className="bg-blue-50 p-2.5 rounded-lg border border-blue-200 text-center text-blue-800">
                      <span className="text-[10px] text-slate-600 block mb-1">Rows Updated</span>
                      <strong className="text-blue-700 text-sm font-bold">{currentSummary.rows_updated}</strong>
                    </div>
                    <div className="bg-amber-50 p-2.5 rounded-lg border border-amber-200 text-center text-amber-800">
                      <span className="text-[10px] text-slate-600 block mb-1">Rows Skipped</span>
                      <strong className="text-amber-700 text-sm font-bold">{currentSummary.rows_skipped}</strong>
                    </div>
                    <div className="bg-[#F8FAFC] p-2.5 rounded-lg border border-slate-200 text-center">
                      <span className="text-[10px] text-slate-500 block mb-1">Duplicate Rows</span>
                      <strong className="text-slate-800 text-sm">{currentSummary.duplicate_rows}</strong>
                    </div>
                  </div>

                  {/* Row validation warning accordion */}
                  <div>
                    <h4 className="text-xs font-bold text-slate-700 mb-2">
                      ⚠️ Row Validation Warnings ({currentSummary.validation_errors ? currentSummary.validation_errors.length : 0})
                    </h4>
                    {(!currentSummary.validation_errors || currentSummary.validation_errors.length === 0) ? (
                      <p className="text-[11px] text-slate-500 bg-[#F8FAFC] p-2.5 rounded-lg border border-slate-200">
                        No validation errors or skip logic warnings triggered in this file.
                      </p>
                    ) : (
                      <div className="bg-[#F8FAFC] rounded-xl border border-slate-200 p-3 max-h-36 overflow-y-auto space-y-1.5 scrollbar-thin">
                        {currentSummary.validation_errors.map((err, idx) => (
                          <div key={idx} className="font-mono text-[10px] text-slate-700 bg-white p-1.5 rounded border border-slate-200">
                            {typeof err === 'object' ? JSON.stringify(err) : String(err)}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 mt-6">
              <button
                onClick={() => { setShowSummaryModal(false); setSummaryData(null); }}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors border border-slate-200"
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
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 w-full max-w-xl rounded-2xl p-6 shadow-2xl flex flex-col justify-between animate-slide-up text-slate-800">
            
            <div>
              <div className="flex items-center gap-3 text-rose-600 border-b border-slate-200 pb-3 mb-4">
                <span className="text-2xl">⚠️</span>
                <div>
                  <h3 className="text-lg font-bold text-slate-800">Dual Re-Upload Conflict Intercepted</h3>
                  <p className="text-xs text-rose-600">Database transaction safety check blocked synchronization.</p>
                </div>
              </div>

              <p className="text-xs text-slate-500 mb-3">
                The spreadsheet uploaded contains records that are already registered in the relational database.
                Below is a detailed log of conflicting identities identified in the transaction block:
              </p>

              {/* Conflict lists */}
              <div className="bg-[#F8FAFC] rounded-xl border border-slate-200 p-3 max-h-48 overflow-y-auto mb-5 space-y-2">
                {conflictData.conflicts && conflictData.conflicts.map((con, index) => (
                  <div key={index} className="flex justify-between items-center text-xs border-b border-slate-100 pb-1.5 last:border-b-0 last:pb-0">
                    <span className="font-semibold text-slate-700"> {con.ticket_no} - {con.full_name}</span>
                    <span className="text-slate-600 bg-white border border-slate-200 px-1.5 py-0.5 rounded text-[10px] font-mono">
                      Metric: {con.quess_batch_no}
                    </span>
                  </div>
                ))}
              </div>

              <div className="bg-slate-50 border border-slate-200 p-3 rounded-lg text-xs text-slate-500 mb-6">
                <strong>[CANCEL]: Abort Ingestion</strong> – Aborts the entire transaction, leaving the database records completely clean and unchanged.
                <br /><br />
                <strong>[UPSERT / UPDATE]: Override & Update</strong> – Forces a re-upload, updating mutable fields for existing entries while keeping intact their other relational states.
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
              <button
                onClick={handleAbortExecute}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all border border-slate-200 hover-scale"
              >
                [CANCEL] Rollback Ingestion
              </button>
              <button
                onClick={handleOverrideExecute}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-sm hover-scale"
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
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/60 backdrop-blur-md p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 w-full max-w-md rounded-2xl p-6 shadow-2xl flex flex-col justify-between text-slate-800">
            <div className="text-center space-y-4">
              <span className="text-4xl block">🚨</span>
              <h3 className="text-lg font-bold text-rose-600">Confirm Destructive Reset Operation</h3>
              <p className="text-xs text-slate-500">
                You are about to wipe target <strong>'{selectedResetTarget.replace("_", " ")}'</strong>. This operation is permanent, ACID-compliant, and cannot be undone. All active transactions will be committed after the purge.
              </p>
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-[11px] text-rose-700 font-mono">
                Wipe Target: {selectedResetTarget.toUpperCase()}
              </div>
            </div>
            
            <div className="flex items-center justify-center gap-3 mt-6 pt-4 border-t border-slate-200">
              <button
                onClick={() => { setShowResetConfirmModal(false); setSelectedResetTarget(""); }}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all border border-slate-200"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowResetConfirmModal(false);
                  handleResetSystem(selectedResetTarget);
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-50 text-white text-xs font-bold transition-all"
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
