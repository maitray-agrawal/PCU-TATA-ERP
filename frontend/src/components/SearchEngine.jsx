import React, { useState, useEffect, useCallback, useRef } from "react";

export default function SearchEngine({ onStudentSelect, selectedStudent, refreshTrigger }) {
  const [queryStr, setQueryStr] = useState("");
  const [students, setStudents] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // Structural check states
  const [qualification, setQualification] = useState("");
  const [trade, setTrade] = useState("");

  const searchRef = useRef(null);
  const API_BASE = "http://localhost:8000/api/v1";

  // Debounced/Triggered API Fetch execution engine
  const fetchStudents = useCallback(async () => {
    if (!queryStr.trim() && !qualification && !trade) {
      setStudents([]);
      return;
    }
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (queryStr.trim()) params.append("query_str", queryStr.trim());
      if (qualification) params.append("qualification_education", qualification);
      if (trade) params.append("trade_stream_branch", trade);

      const response = await fetch(`${API_BASE}/students/search-card?${params.toString()}`);
      if (response.ok) {
        const data = await response.json();
        setStudents(data);
      }
    } catch (error) {
      console.error("Search query execution failure:", error);
    } finally {
      setIsLoading(false);
    }
  }, [queryStr, qualification, trade]);

  // Handle Input Changes Auto-Fetch Debounce
  useEffect(() => {
    const handler = setTimeout(() => {
      fetchStudents();
    }, 200);
    return () => clearTimeout(handler);
  }, [queryStr, qualification, trade, refreshTrigger]);

  // Click Outside Directive to Collapse Open Modals
  useEffect(() => {
    function handleClickOutside(event) {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setStudents([]);
        setIsFilterOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelectStudent = (student) => {
    if (onStudentSelect) {
      onStudentSelect(student);
    }
    setStudents([]);
    setQueryStr("");
    setIsFilterOpen(false);
  };

  // ==========================================
  // VIEW MODE A: COMPACT RIGHT SIDEBAR MODE
  // ==========================================
  if (selectedStudent) {
    return (
      <div 
        ref={searchRef}
        className="fixed top-24 right-6 w-85 bg-slate-900/95 border border-slate-700/80 p-4 rounded-2xl shadow-2xl z-50 divide-y divide-slate-800/60 animate-in fade-in slide-in-from-right-5 duration-200"
      >
        <div className="flex items-center justify-between pb-3">
          <div>
            <h4 className="text-xs font-bold tracking-wider text-slate-200 uppercase">Quick Finder Portal</h4>
            <p className="text-[10px] text-slate-400">Search another profile</p>
          </div>
          <span className="text-[9px] bg-cyan-500/10 text-cyan-400 px-2 py-0.5 rounded border border-cyan-500/20 font-mono font-bold">
            Sidebar Active
          </span>
        </div>

        <div className="pt-3 space-y-3">
          {/* SEARCH FIELD BAR */}
          <div className="relative flex items-center bg-slate-950 border border-slate-800 focus-within:border-brand-500 rounded-xl px-3 py-2.5 transition-all">
            <input
              type="text"
              value={queryStr}
              onChange={(e) => setQueryStr(e.target.value)}
              placeholder="Search Ticket, Name..."
              className="w-full bg-transparent text-xs text-slate-200 placeholder-slate-500 outline-none"
            />
            <div className="flex items-center gap-1.5 ml-2">
              {queryStr && (
                <button onClick={() => { setQueryStr(""); setStudents([]); }} className="text-slate-500 hover:text-rose-400 text-[10px]">✕</button>
              )}
              {isLoading && <span className="w-3 h-3 rounded-full border-2 border-brand-500 border-t-transparent animate-spin"></span>}
              <button 
                onClick={() => setIsFilterOpen(!isFilterOpen)}
                className={`text-[10px] px-1.5 py-0.5 rounded border transition-all ${isFilterOpen || qualification || trade ? 'border-brand-500 text-brand-400 bg-brand-500/5' : 'border-slate-700 text-slate-400'}`}
              >
                ⚙️
              </button>
            </div>
          </div>

          {/* COMPACT SIDEBAR INLINE FILTER DRAWER */}
          {isFilterOpen && (
            <div className="bg-slate-950 border border-slate-800/80 p-3 rounded-xl space-y-3 text-[11px] animate-slide-up">
              <div>
                <span className="text-[9px] font-bold text-slate-500 uppercase block mb-1">Qualification</span>
                <select value={qualification} onChange={(e) => setQualification(e.target.value)} className="w-full bg-slate-900 border border-slate-700 rounded p-1 text-slate-300 outline-none">
                  <option value="">All</option>
                  <option value="12th">12th Grade</option>
                  <option value="ITI">ITI Diploma</option>
                </select>
              </div>
              <div>
                <span className="text-[9px] font-bold text-slate-500 uppercase block mb-1">Trade / Branch</span>
                <select value={trade} onChange={(e) => setTrade(e.target.value)} className="w-full bg-slate-900 border border-slate-700 rounded p-1 text-slate-300 outline-none">
                  <option value="">All Trades</option>
                  <option value="Machinist">Machinist</option>
                  <option value="Electrical">Electrical</option>
                  <option value="Fitter">Fitter</option>
                  <option value="Computer ITI">Computer ITI</option>
                  <option value="Electronics">Electronics</option>
                </select>
              </div>
            </div>
          )}

          {/* ABSOLUTE FLOATING DROP-UP/DOWN SUGGESTIONS MENU */}
          {students.length > 0 && (
            <div className="absolute right-0 left-0 mt-1 bg-slate-950 border border-slate-800 rounded-xl shadow-2xl max-h-56 overflow-y-auto z-50 divide-y divide-slate-900">
              {students.map((student) => (
                <div
                  key={student.student_id}
                  onClick={() => handleSelectStudent(student)}
                  className="p-3 hover:bg-slate-900 cursor-pointer transition-colors flex justify-between items-center text-left text-xs"
                >
                  <div className="truncate pr-2">
                    <span className="font-bold text-slate-200 block truncate">{student.full_name}</span>
                    <span className="text-[9px] text-slate-400 block mt-0.5 truncate">
                      {student.academics?.quess_batch_no || "No Batch"} • {student.academics?.stream_branch || "General"}
                    </span>
                  </div>
                  <span className="font-mono text-[9px] bg-slate-900 border border-slate-800 px-1.5 py-0.5 rounded text-slate-400 shrink-0">
                    {student.ticket_no}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* EDGE CASE EMPTY FEED CONTAINER */}
          {queryStr.trim() && students.length === 0 && !isLoading && (
            <div className="bg-slate-950 border border-slate-800/80 p-3 rounded-xl text-center text-[10px] text-slate-400">
              ⚠️ No student records matched.
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // VIEW MODE B: INITIAL CENTER-STAGED GATEWAY Layout
  // ==========================================
  return (
    <div 
      ref={searchRef}
      className="transition-all duration-500 w-full max-w-2xl mx-auto min-h-[50vh] flex flex-col justify-center items-center"
    >
      <div className="w-full glass-panel p-6 rounded-3xl shadow-2xl border border-dark-border bg-dark-panel/90 relative hover-scale" style={{ isolation: 'isolate' }}>
        
        <div className="text-center mb-5">
          <h2 className="text-xl font-bold tracking-wider text-slate-200">ENTERPRISE STUDENT REGISTRATION GATEWAY</h2>
          <p className="text-xs text-slate-400 mt-1">Unified partial lookup by Batch Code (B-...), Ticket ID (T-...), or Name.</p>
          <button
            onClick={async () => {
              if (window.confirm("🚨 WARNING: Are you sure you want to permanently clear all registered student and PNPC attendance records from database?")) {
                const response = await fetch(`${API_BASE}/database/clear`, { method: "POST" });
                if (response.ok) {
                  alert("Database wiped successfully. Seed sample data deleted.");
                  window.location.reload();
                } else {
                  alert("Failed to wipe database.");
                }
              }
            }}
            className="mt-2 text-[10px] bg-rose-950/40 hover:bg-rose-900/60 text-rose-400 font-bold px-3 py-1 rounded-lg border border-rose-500/20 transition-all hover-scale"
          >
            🧹 Delete Sample Data & Wipe Database
          </button>
        </div>

        {/* COMPOSITE SEARCH BAR FRAME */}
        <div className="relative flex flex-col bg-dark-bg/95 border border-dark-border focus-within:border-brand-500 rounded-2xl transition-all pr-3 focus-within:ring-2 focus-within:ring-brand-500/10">
          <div className="flex items-center w-full">
            <input
              type="text"
              value={queryStr}
              onChange={(e) => setQueryStr(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  fetchStudents();
                }
              }}
              placeholder="Type T-1001, B-2026-A, Aarav Sharma..."
              className="w-full bg-transparent px-5 py-4 text-sm text-slate-200 placeholder-slate-500 outline-none"
            />
            
            <div className="flex items-center gap-2">
              {queryStr && (
                <button
                  onClick={() => {
                    setQueryStr("");
                    setStudents([]);
                  }}
                  className="p-1.5 text-slate-400 hover:text-rose-400 text-xs transition-all font-bold"
                  title="Clear search input"
                >
                  ✕
                </button>
              )}

              {isLoading && (
                <span className="w-4 h-4 rounded-full border-2 border-brand-500 border-t-transparent animate-spin inline-block"></span>
              )}
              
              <button
                onClick={() => setIsFilterOpen(!isFilterOpen)}
                className={`p-2 rounded-xl text-xs font-bold border transition-all ${
                  isFilterOpen || qualification || trade
                    ? "bg-brand-500/10 border-brand-500/30 text-brand-400"
                    : "bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-slate-200"
                }`}
                title="Toggle filter scope drawer"
              >
                ⚙️ Filter
              </button>
            </div>
          </div>
          {queryStr && (
            <div className="px-5 pb-2 text-[10px] font-mono text-brand-400 flex items-center gap-1.5 border-t border-dark-border/20 pt-1.5">
              <span>🔍 Mode:</span>
              <span>
                {queryStr.toUpperCase().startsWith("T-") 
                  ? "Searching by Ticket ID" 
                  : queryStr.toUpperCase().startsWith("B-") 
                    ? "Searching by Batch Code" 
                    : "Searching by Student Name"}
              </span>
            </div>
          )}
        </div>

        {/* QUICK-FILTER PILLS DISPLAY */}
        {(qualification || trade) && (
          <div className="flex flex-wrap gap-2 mt-3 text-[10px] items-center">
            <span className="text-slate-500 font-bold uppercase tracking-wider">Active Filters:</span>
            {qualification && (
              <span className="bg-brand-500/15 text-brand-400 border border-brand-500/30 px-2.5 py-1 rounded-full flex items-center gap-1">
                🎓 {qualification === "12th" ? "12th Grade" : "ITI Diploma"}
                <button onClick={() => setQualification("")} className="hover:text-rose-400 ml-1 font-black">✕</button>
              </span>
            )}
            {trade && (
              <span className="bg-sky-500/15 text-sky-400 border border-sky-500/30 px-2.5 py-1 rounded-full flex items-center gap-1">
                🔧 {trade}
                <button onClick={() => setTrade("")} className="hover:text-rose-400 ml-1 font-black">✕</button>
              </span>
            )}
            <button 
              onClick={() => { setQualification(""); setTrade(""); }}
              className="text-brand-400 hover:text-brand-300 font-bold underline ml-1"
            >
              Reset All
            </button>
          </div>
        )}

        {/* COMFORT FILTER DRAWER CHASSIS */}
        {isFilterOpen && (
          <div className="mt-4 p-4 rounded-xl border border-dark-border/80 bg-dark-bg/60 space-y-4 animate-slide-up text-xs">
            <div className="flex justify-between items-center text-[10px] text-slate-400 font-bold border-b border-dark-border/40 pb-2">
              <span>NARROW HOME SEARCH SCOPE</span>
              <button 
                onClick={() => { setQualification(""); setTrade(""); }}
                className="text-brand-400 hover:text-brand-300 font-semibold"
              >
                Clear Filters
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] text-slate-400 font-bold block mb-2 uppercase tracking-wider">Qualification</label>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input type="radio" name="qual" checked={qualification === ""} onChange={() => setQualification("")} className="accent-brand-500" />
                    <span>All Qualifications</span>
                  </label>
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input type="radio" name="qual" checked={qualification === "12th"} onChange={() => setQualification("12th")} className="accent-brand-500" />
                    <span>12th Grade (HSC)</span>
                  </label>
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input type="radio" name="qual" checked={qualification === "ITI"} onChange={() => setQualification("ITI")} className="accent-brand-500" />
                    <span>ITI Diploma</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="text-[10px] text-slate-400 font-bold block mb-2 uppercase tracking-wider">Trade / Stream Branch</label>
                <select
                  value={trade}
                  onChange={(e) => setTrade(e.target.value)}
                  className="w-full bg-dark-panel border border-dark-border rounded-lg px-2.5 py-1.5 text-xs text-slate-300 outline-none"
                >
                  <option value="">All Trades</option>
                  <option value="Machinist">Machinist</option>
                  <option value="Electrical">Electrical</option>
                  <option value="Fitter">Fitter</option>
                  <option value="Computer ITI">Computer ITI</option>
                  <option value="Electronics">Electronics</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* DEFAULT FLOATING DROPDOWN SUGGESTIONS LIST CONTAINER */}
        {students.length > 0 && (
          <div className="absolute z-50 left-0 right-0 mt-2 bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden max-h-60 overflow-y-auto">
            <div className="p-2 space-y-1">
              {students.map((student) => (
                <div
                  key={student.student_id}
                  onClick={() => handleSelectStudent(student)}
                  className="p-3 hover:bg-slate-800 rounded-lg cursor-pointer flex justify-between items-center transition-all text-xs border border-transparent hover:border-slate-700/60 text-left"
                >
                  <div>
                    <span className="font-bold text-slate-200">{student.full_name}</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      Batch: {student.academics?.quess_batch_no} • {student.academics?.stream_branch || "General"}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] bg-slate-800 border border-slate-700/60 px-2 py-0.5 rounded text-slate-300">
                    {student.ticket_no}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* NO PROFILE MATCH DIALOG WINDOW */}
        {queryStr.trim() && students.length === 0 && !isLoading && (
          <div className="absolute z-50 left-0 right-0 mt-2 bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden">
            <div className="p-4 text-center text-xs text-slate-400 space-y-1">
              <p>⚠️ No student profiles matched your search terms.</p>
              <p className="text-[10px] text-slate-500">Tip: Check the ticket format (e.g. <strong className="text-slate-300">T-1001</strong>) or search for single words like <strong className="text-slate-300">Aarav</strong> or batch prefix <strong className="text-slate-300">B-2026</strong>.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}