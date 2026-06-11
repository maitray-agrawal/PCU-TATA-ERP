import React, { useState, useEffect } from "react";

export default function Dashboard() {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const API_BASE = "http://localhost:8000/api/v1";

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/attendance/analytics`);
      if (response.ok) {
        const data = await response.json();
        setAnalytics(data);
        setError(null);
      } else {
        setError("Failed to fetch dashboard metrics.");
      }
    } catch (err) {
      setError("Network error connecting to API gateway.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3 text-slate-400">
        <div className="w-10 h-10 border-4 border-brand-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs font-semibold animate-pulse">Fetching analytics engine data...</p>
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <div className="glass-panel border border-rose-500/20 rounded-xl p-8 text-center text-rose-400 max-w-lg mx-auto mt-10">
        <p className="font-semibold">{error || "No analytics data available"}</p>
        <button
          onClick={fetchAnalytics}
          className="mt-4 px-4 py-2 bg-rose-950/40 border border-rose-500/30 hover:border-rose-400 text-rose-400 text-xs font-bold rounded-lg transition-all hover-scale"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  // Calculate Latest Day Attendance Rate
  const totalLatest = analytics.presents_latest + analytics.absents_latest;
  const latestRate = totalLatest > 0 ? ((analytics.presents_latest / totalLatest) * 100).toFixed(1) : "0.0";

  return (
    <div className="space-y-6 animate-fade-in">
      
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-100 flex items-center gap-2">
            <span className="w-3 h-3 bg-brand-500 rounded-full"></span>
            PNPC Daily Manpower Analytics Dashboard
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time synchronization monitoring, batch attendance metrics, and stipend eligibility tracking.
          </p>
        </div>
        <button
          onClick={fetchAnalytics}
          className="px-3.5 py-2 bg-slate-900 border border-dark-border hover:bg-slate-800 text-slate-200 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 self-start md:self-auto hover-scale"
        >
          🔄 Refresh Metrics
        </button>
      </div>

      {/* METRIC CARD STATS GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Total Registered */}
        <div className="glass-panel rounded-xl p-5 border border-dark-border/60 hover-scale">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Total Registered</p>
              <h3 className="text-2xl font-black text-slate-100 mt-1">{analytics.total_students}</h3>
            </div>
            <span className="p-2 bg-brand-500/10 text-brand-400 rounded-lg text-lg">👥</span>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
            <span className="text-brand-400 font-bold">{analytics.active_students} Active</span>
            <span>demographics</span>
          </div>
        </div>

        {/* Stipend Eligible */}
        <div className="glass-panel rounded-xl p-5 border border-dark-border/60 hover-scale">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Payout Eligible</p>
              <h3 className="text-2xl font-black text-emerald-400 mt-1">{analytics.payout_eligible_count}</h3>
            </div>
            <span className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg text-lg">💰</span>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
            <span className="text-emerald-400 font-bold">
              {analytics.total_students > 0
                ? ((analytics.payout_eligible_count / analytics.total_students) * 100).toFixed(0)
                : 0}%
            </span>
            <span>met the mandatory &gt;= 15 days rule</span>
          </div>
        </div>

        {/* Latest Attendance Rate */}
        <div className="glass-panel rounded-xl p-5 border border-dark-border/60 hover-scale">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Latest Day Rate</p>
              <h3 className="text-2xl font-black text-sky-400 mt-1">{latestRate}%</h3>
            </div>
            <span className="p-2 bg-sky-500/10 text-sky-400 rounded-lg text-lg">📊</span>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
            <span className="text-sky-400 font-bold">{analytics.presents_latest} Present</span>
            <span>on {analytics.latest_date || "N/A"}</span>
          </div>
        </div>

        {/* Latest Absents */}
        <div className="glass-panel rounded-xl p-5 border border-dark-border/60 hover-scale">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Latest Absentees</p>
              <h3 className="text-2xl font-black text-rose-400 mt-1">{analytics.absents_latest}</h3>
            </div>
            <span className="p-2 bg-rose-500/10 text-rose-400 rounded-lg text-lg">🚨</span>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
            <span className="text-rose-400 font-bold">Absent Rate: </span>
            <span>{totalLatest > 0 ? ((analytics.absents_latest / totalLatest) * 100).toFixed(1) : "0.0"}%</span>
          </div>
        </div>

      </div>

      {/* DETAILED METRICS GROUPS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Batch-wise Metrics */}
        <div className="glass-panel rounded-xl p-6 border border-dark-border/60 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100 mb-4 flex items-center gap-2">
              <span className="w-2.5 h-2.5 bg-brand-500 rounded-full"></span>
              Batch-wise Attendance Analytics
            </h3>
            <div className="space-y-4">
              {analytics.batch_metrics.length === 0 ? (
                <p className="text-xs text-slate-400">No batches registered.</p>
              ) : (
                analytics.batch_metrics.map((bm, index) => (
                  <div key={index} className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-300">{bm.batch}</span>
                      <span className="text-brand-400 font-bold">{bm.attendance_rate}%</span>
                    </div>
                    <div className="w-full h-2 bg-dark-bg border border-dark-border/40 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-brand-600 to-brand-400 rounded-full transition-all duration-500"
                        style={{ width: `${bm.attendance_rate}%` }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-500">
                      <span>Students: {bm.student_count}</span>
                      <span>Present: {bm.presents} | Absent: {bm.absents}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* District-wise Metrics */}
        <div className="glass-panel rounded-xl p-6 border border-dark-border/60 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100 mb-4 flex items-center gap-2">
              <span className="w-2.5 h-2.5 bg-amber-500 rounded-full"></span>
              Geographic (District) Attendance Analytics
            </h3>
            <div className="space-y-4">
              {analytics.district_metrics.length === 0 ? (
                <p className="text-xs text-slate-400">No districts registered.</p>
              ) : (
                analytics.district_metrics.slice(0, 5).map((dm, index) => (
                  <div key={index} className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-300 capitalize">{dm.district.trim()}</span>
                      <span className="text-amber-400 font-bold">{dm.attendance_rate}%</span>
                    </div>
                    <div className="w-full h-2 bg-dark-bg border border-dark-border/40 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-600 to-amber-400 rounded-full transition-all duration-500"
                        style={{ width: `${dm.attendance_rate}%` }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-500">
                      <span>Students: {dm.student_count}</span>
                      <span>Present: {dm.presents} | Absent: {dm.absents}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

      </div>

      {/* THIRD ROW: WORKPLACE & TRENDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Workplace Distribution */}
        <div className="glass-panel rounded-xl p-6 border border-dark-border/60">
          <h3 className="text-sm font-bold text-slate-100 mb-4 flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-sky-500 rounded-full"></span>
            Workplace / Shop Floor Distribution
          </h3>
          {analytics.workplace_metrics.length === 0 ? (
            <p className="text-xs text-slate-400">No workplace attendance records.</p>
          ) : (
            <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
              {analytics.workplace_metrics.map((wm, index) => {
                const total = wm.presents + wm.absents;
                const pct = total > 0 ? ((wm.presents / total) * 100).toFixed(0) : 0;
                return (
                  <div key={index} className="p-3 bg-dark-bg/40 border border-dark-border/30 rounded-lg flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-200">{wm.workplace}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Logs: {total} | Presents: {wm.presents} | Absents: {wm.absents}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-sky-400 font-mono font-bold text-sm">{pct}%</span>
                      <p className="text-[9px] uppercase font-bold text-slate-500">Present</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Monthly Attendance Trends */}
        <div className="glass-panel rounded-xl p-6 border border-dark-border/60">
          <h3 className="text-sm font-bold text-slate-100 mb-4 flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-indigo-500 rounded-full"></span>
            Monthly Attendance Rate Trend
          </h3>
          {analytics.monthly_metrics.length === 0 ? (
            <p className="text-xs text-slate-400">No historical monthly attendance records.</p>
          ) : (
            <div className="space-y-3.5">
              {analytics.monthly_metrics.map((mm, index) => (
                <div key={index} className="flex items-center gap-3">
                  <span className="text-xs font-mono font-bold text-slate-400 w-16">{mm.month}</span>
                  <div className="flex-1 h-5 bg-dark-bg border border-dark-border/40 rounded-lg overflow-hidden flex">
                    <div
                      className="bg-indigo-600/80 hover:bg-indigo-500 transition-colors flex items-center justify-center text-[10px] font-bold text-white"
                      style={{ width: `${mm.attendance_rate}%` }}
                    >
                      {mm.attendance_rate}%
                    </div>
                    <div
                      className="bg-rose-950/40"
                      style={{ width: `${100 - mm.attendance_rate}%` }}
                    ></div>
                  </div>
                </div>
              ))}
              <div className="pt-2 flex justify-between text-[9px] uppercase font-bold text-slate-500 font-mono">
                <span>Month</span>
                <span>Attendance Rate (%)</span>
              </div>
            </div>
          )}
        </div>

      </div>

    </div>
  );
}
