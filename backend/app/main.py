from fastapi import FastAPI, Depends, UploadFile, File, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, text
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
import io
import os
import pandas as pd

# ReportLab PDF compiler dependencies
from reportlab.lib.pagesizes import letter, landscape
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors

from .database import engine, Base, get_db, SessionLocal
from .models import Student, AdmissionAcademic, Compliance, Finance, StudentAttendanceLedger, AttendanceUploadHistory, IngestionErrorLog, DynamicMapping
from .schemas import StudentResponse, IngestionConflictResponse
from .etl import process_sync_workbook, detect_source_layer
from .pnpc import sync_pnpc_attendance, parse_spreadsheet_to_df

# Build database schema (SQLite)
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Aether Enterprise ERP API Gateway",
    description="Refactored High-Performance ERP Systems Backend with universal synchronizer and dynamic ReportLab PDF compiler",
    version="3.0.0"
)

# Enable CORS for frontend linkage
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def initialize_default_mappings(db: Session):
    from datetime import datetime
    if db.query(DynamicMapping).count() > 0:
        return
        
    std_mapping = {
        "per_no": "Per No",
        "ticket_no": "Ticket No",
        "full_name": "Full Name",
        "gender": "Gender",
        "dob": "DOB",
        "contact_no": "Contact No",
        "email": "Email",
        "address": "Address",
        "district": "District",
        "state": "State",
        "pincode": "Pincode",
        "father_name": "Father Name",
        "mother_name": "Mother Name",
        "last_name": "Last Name",
        "religion": "Religion",
        "cast_category": "Cast Category",
        "blood_group": "Blood Group",
        "mother_tongue": "Mother Tongue",
        "marital_status": "Marital Status",
        "quess_batch_no": "Quess Batch No",
        "qualification_education": "Qualification",
        "date_of_joining": "Date of Joining",
        "date_of_admission": "Date of Admission",
        "stream_branch": "Stream/Branch",
        "tenth_percentage": "10th Percentage",
        "twelfth_iti_percentage": "12th/ITI Percentage",
        "prior_institute": "Prior Institute",
        "enrollment_gaps": "Enrollment Gaps",
        "sr_no": "Sr No",
        "prn": "PRN",
        "medical_no": "Medical No",
        "apprentice_no": "Apprentice No"
    }
    
    comp_mapping = {
        "per_no": "Per No",
        "is_lc_submitted": "Is LC Submitted",
        "pending_documents_array": "Pending Documents",
        "admission_status": "Admission Status",
        "bank_name": "Bank Name",
        "account_no": "Account No",
        "ifsc_code": "IFSC Code"
    }
    
    att_mapping = {
        "per_no": "Per No",
        "date": "Date",
        "status": "Remarks",
        "shift": "Shift",
        "in_time": "In Time",
        "out_time": "Out Time",
        "total_hours": "Total Hours",
        "remarks": "Remarks",
        "employee_grade": "Employee Grade",
        "psa": "PSA",
        "psa_text": "PSA Text",
        "cost_centre": "Cost Centre"
    }

    db.add(DynamicMapping(
        version=1,
        name="Version 1 - Default System Mapping",
        mapping_type="student_master",
        mapping_json=std_mapping,
        created_at=datetime.utcnow().isoformat(),
        is_active=True
    ))
    db.add(DynamicMapping(
        version=1,
        name="Version 1 - Default System Mapping",
        mapping_type="compliance",
        mapping_json=comp_mapping,
        created_at=datetime.utcnow().isoformat(),
        is_active=True
    ))
    db.add(DynamicMapping(
        version=1,
        name="Version 1 - Default System Mapping",
        mapping_type="attendance",
        mapping_json=att_mapping,
        created_at=datetime.utcnow().isoformat(),
        is_active=True
    ))
    db.commit()
    print("INFO: Successfully initialized default dynamic mappings (Version 1).")

@app.on_event("startup")
def startup_event():
    # Ensure newer columns exist in attendance_upload_history (SQLite safe migration)
    db = SessionLocal()
    try:
        # Check if rows_inserted exists in attendance_upload_history
        db.execute(text("SELECT rows_inserted FROM attendance_upload_history LIMIT 1"))
    except Exception:
        # Table exists but might lack the new columns. Alter table!
        try:
            db.execute(text("ALTER TABLE attendance_upload_history ADD COLUMN rows_inserted INTEGER DEFAULT 0"))
            db.execute(text("ALTER TABLE attendance_upload_history ADD COLUMN rows_updated INTEGER DEFAULT 0"))
            db.execute(text("ALTER TABLE attendance_upload_history ADD COLUMN upload_user TEXT DEFAULT 'System Admin'"))
            db.execute(text("ALTER TABLE attendance_upload_history ADD COLUMN failure_reason TEXT"))
            db.commit()
            print("INFO: Successfully migrated attendance_upload_history table with new columns.")
        except Exception as alter_err:
            print(f"ERROR altering attendance_upload_history: {alter_err}")

    try:
        # Check if mapping_version exists in attendance_upload_history
        db.execute(text("SELECT mapping_version FROM attendance_upload_history LIMIT 1"))
    except Exception:
        try:
            db.execute(text("ALTER TABLE attendance_upload_history ADD COLUMN mapping_version TEXT"))
            db.commit()
            print("INFO: Successfully added mapping_version column to attendance_upload_history.")
        except Exception as alter_err:
            print(f"ERROR altering mapping_version: {alter_err}")
    finally:
        db.close()

    db = SessionLocal()
    try:
        initialize_default_mappings(db)
    except Exception as e:
        print(f"ERROR initializing default mappings: {e}")
    finally:
        db.close()

    # Automatically sync the live PNPC spreadsheet if it exists on boot
    db = SessionLocal()
    try:
        base_dir = os.path.dirname(os.path.abspath(__file__))
        csv_path = os.path.join(base_dir, "..", "live_pnpc_sheet.csv")
        xlsx_path = os.path.join(base_dir, "..", "live_pnpc_sheet.xlsx")
        live_path = csv_path if os.path.exists(csv_path) else (xlsx_path if os.path.exists(xlsx_path) else None)
        if live_path:
            with open(live_path, "rb") as f:
                contents = f.read()
            filename = os.path.basename(live_path)
            sync_pnpc_attendance(contents, filename, db, override=True)
            print("INFO: Live PNPC spreadsheet loaded and parsed automatically on boot.")
    except Exception as e:
        print(f"ERROR: Failed auto-syncing live PNPC sheet on startup: {e}")
    finally:
        db.close()

@app.post("/api/v1/database/clear")
def clear_database(db: Session = Depends(get_db)):
    """
    Wipes the active database entirely and recreates empty schemas, clearing any sample data.
    """
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    return {"success": True, "message": "Database successfully wiped clean. All sample data cleared."}

@app.post("/api/v1/sync/live-trigger")
def trigger_live_pnpc_sync(db: Session = Depends(get_db)):
    """
    Triggers automatic daily sync from the live spreadsheet saved on the disk.
    If no live file exists, returns a status warning.
    """
    base_dir = os.path.dirname(os.path.abspath(__file__))
    csv_path = os.path.join(base_dir, "..", "live_pnpc_sheet.csv")
    xlsx_path = os.path.join(base_dir, "..", "live_pnpc_sheet.xlsx")
    
    live_path = csv_path if os.path.exists(csv_path) else (xlsx_path if os.path.exists(xlsx_path) else None)
    if not live_path:
        return {"success": False, "message": "No live PNPC spreadsheet has been uploaded yet."}
        
    try:
        with open(live_path, "rb") as f:
            contents = f.read()
        filename = os.path.basename(live_path)
        result = sync_pnpc_attendance(contents, filename, db, override=True)
        return {
            "success": result.get("success", False),
            "message": "Live PNPC spreadsheet synchronized automatically!",
            "details": result
        }
    except Exception as e:
        return {"success": False, "message": f"Failed to sync live spreadsheet: {str(e)}"}

def generate_pdf_report(logs: List[StudentAttendanceLedger]) -> io.BytesIO:
    """
    Tabular PDF print layout compiler using ReportLab.
    Enforces precise grid alignment, page landscape margins, and overall aggregates box.
    """
    output = io.BytesIO()
    doc = SimpleDocTemplate(
        output, 
        pagesize=landscape(letter), 
        rightMargin=30, 
        leftMargin=30, 
        topMargin=30, 
        bottomMargin=30
    )
    story = []
    
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        'TitleStyle', parent=styles['Heading1'], fontSize=16, textColor=colors.HexColor('#0F172A'), spaceAfter=4
    )
    subtitle_style = ParagraphStyle(
        'SubtitleStyle', parent=styles['Normal'], fontSize=9, textColor=colors.HexColor('#475569'), spaceAfter=15
    )
    
    story.append(Paragraph("PCU-TATA STUDENT MANAGEMENT SYSTEM", title_style))
    story.append(Paragraph("DAILY PNPC SEGMENTED ATTENDANCE LEDGER PRINT REPORT", subtitle_style))
    
    # Grid contents
    headers = ["Ticket No", "Student Name", "Date", "Shift", "Workplace/PSA", "In Time", "Out Time", "Status"]
    data = [headers]
    
    presents = 0
    absents = 0
    
    for log in logs:
        name = log.student.full_name if log.student else "Registered Student"
        in_t = log.in_time or "—"
        out_t = log.out_time or "—"
        data.append([
            log.ticket_no,
            name,
            log.date,
            log.shift or "—",
            log.shop_floor or "Shop Floor",
            in_t,
            out_t,
            log.status
        ])
        
        if log.status == "Present":
            presents += 1
        else:
            absents += 1
            
    # Layout metrics table style
    t = Table(data, colWidths=[60, 130, 70, 75, 120, 60, 60, 65])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#1E293B')),
        ('TEXTCOLOR', (0,0), (-1,0), colors.white),
        ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,0), 9),
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('BOTTOMPADDING', (0,0), (-1,0), 6),
        ('TOPPADDING', (0,0), (-1,0), 6),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#E2E8F0')),
        ('FONTNAME', (0,1), (-1,-1), 'Helvetica'),
        ('FONTSIZE', (0,1), (-1,-1), 8),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#F8FAFC')]),
        ('TEXTCOLOR', (0,1), (-1,-1), colors.HexColor('#334155')),
        ('BOTTOMPADDING', (0,1), (-1,-1), 4),
        ('TOPPADDING', (0,1), (-1,-1), 4),
    ]))
    story.append(t)
    story.append(Spacer(1, 15))
    
    # Totals Summary Box
    summary_text = f"<b>Total Segmented Logs:</b> {len(logs)} | <b>Presents:</b> {presents} | <b>Absents:</b> {absents}"
    summary_style = ParagraphStyle(
        'SummaryStyle',
        parent=styles['Normal'],
        fontSize=9,
        textColor=colors.HexColor('#0F172A'),
        backColor=colors.HexColor('#F1F5F9'),
        borderColor=colors.HexColor('#CBD5E1'),
        borderWidth=1,
        borderPadding=8
    )
    story.append(Paragraph(summary_text, summary_style))
    
    doc.build(story)
    output.seek(0)
    return output

@app.post("/api/v1/sync/upload")
def sync_universal_spreadsheet(
    file: UploadFile = File(...),
    override: bool = Query(True, description="Flag to force overwrite and update mutable fields in database"),
    threshold: float = Query(0.20, description="Invalid rows percentage threshold to fail the entire file"),
    duplicate_mode: str = Query("update", description="Handling duplicates: 'update' or 'skip'"),
    upload_user: str = Query("System Admin", description="User uploading the file"),
    db: Session = Depends(get_db)
):
    """
    UNIVERSAL SYNCHRONIZER UPLOAD GATEWAY.
    Processes any user binary spreadsheet (.xlsx, .xls, .xlsb, .csv), detects the data structure,
    and runs the appropriate parser atomically. Enforces duplicate reject boundaries.
    """
    if not file.filename.endswith((".xlsx", ".xls", ".xlsb", ".csv")):
        raise HTTPException(status_code=400, detail="Only Excel or CSV spreadsheets are accepted.")

    contents = file.file.read()
    
    # Peek columns to route spreadsheet
    try:
        df = parse_spreadsheet_to_df(contents, file.filename)
        # Pandas Safety check
        if df.empty:
            raise ValueError("Parsed DataFrame is empty.")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to parse spreadsheet content: {str(e)}")

    cols_clean = [str(c).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", "") for c in df.columns]
    has_perno = any("perno" in col or "persnl" in col or col in ["perno", "per.no", "personnelno", "personnelnumber", "personnel"] for col in cols_clean)
    has_date = any("date" in col and "joining" not in col and "admission" not in col and "birth" not in col and "dob" not in col for col in cols_clean)
    has_pnpc_kws = any(kw in col for kw in ["psatext", "esg", "employeegrade", "employeecategory"] for col in cols_clean)
    is_pnpc_ledger = (has_perno and has_date) or has_pnpc_kws

    if is_pnpc_ledger:
        # Route to PNPC Parser!
        result = sync_pnpc_attendance(
            contents,
            file.filename,
            db,
            override=override,
            threshold=threshold,
            duplicate_mode=duplicate_mode,
            upload_user=upload_user
        )
    else:
        # Write to temp file for workbook sheets detection
        temp_path = f"sync_temp_{file.filename}"
        try:
            with open(temp_path, "wb") as f:
                f.write(contents)
            result = process_sync_workbook(temp_path, db, override=override)
        except Exception as e:
            result = {"success": False, "error": f"ETL processing error: {str(e)}"}
        finally:
            if os.path.exists(temp_path):
                os.remove(temp_path)

    # COLLISION DETECTED - HTTP 409 (kept for backward compatibility of tests when override=False)
    if result.get("conflict"):
        raise HTTPException(
            status_code=409, 
            detail={
                "error": "Dual re-upload conflict intercepted.",
                "conflicts": result.get("conflicts", []),
                "message": "Previously synchronized records found in database. Choose to cancel or override mutable fields."
            }
        )

    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error") or result.get("reason"))

    if is_pnpc_ledger:
        # Save PNPC spreadsheet to disk permanently
        ext = os.path.splitext(file.filename)[1]
        base_dir = os.path.dirname(os.path.abspath(__file__))
        live_path = os.path.join(base_dir, "..", f"live_pnpc_sheet{ext}")
        try:
            with open(live_path, "wb") as f:
                f.write(contents)
            # Delete other formats to prevent duplicate live files
            for other_ext in [".xlsx", ".xls", ".xlsb", ".csv"]:
                if other_ext != ext:
                    other_path = os.path.join(base_dir, "..", f"live_pnpc_sheet{other_ext}")
                    if os.path.exists(other_path):
                        os.remove(other_path)
        except Exception as e:
            print(f"ERROR saving live sheet: {e}")

    return result

@app.post("/api/v1/sync/upload-multiple")
def sync_multiple_spreadsheets(
    files: List[UploadFile] = File(...),
    override: bool = Query(True, description="Flag to force overwrite and update mutable fields in database"),
    threshold: float = Query(0.20, description="Invalid rows percentage threshold to fail the entire file"),
    duplicate_mode: str = Query("update", description="Handling duplicates: 'update' or 'skip'"),
    upload_user: str = Query("System Admin", description="User uploading the file"),
    db: Session = Depends(get_db)
):
    """
    Ingests multiple PNPC attendance spreadsheets.
    Supports transactional file isolation, configurable thresholds, duplicate modes,
    and returns a complete summary report of the batch ingestion.
    """
    all_contents = []
    all_filenames = []
    
    for file in files:
        if not file.filename.endswith((".xlsx", ".xls", ".xlsb", ".csv")):
            raise HTTPException(status_code=400, detail=f"File {file.filename} is not a valid Excel or CSV spreadsheet.")
        try:
            contents = file.file.read()
            all_contents.append(contents)
            all_filenames.append(file.filename)
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to read file {file.filename}: {str(e)}")
            
    # Check if all files look like PNPC spreadsheets
    for contents, filename in zip(all_contents, all_filenames):
        try:
            df = parse_spreadsheet_to_df(contents, filename)
            # Pandas Safety Check
            if df.empty:
                raise ValueError("Parsed DataFrame is empty.")
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to parse spreadsheet content in {filename}: {str(e)}")
            
        cols_clean = [str(c).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", "") for c in df.columns]
        has_perno = any("perno" in col or "persnl" in col or col in ["perno", "per.no", "personnelno", "personnelnumber", "personnel"] for col in cols_clean)
        has_date = any("date" in col and "joining" not in col and "admission" not in col and "birth" not in col and "dob" not in col for col in cols_clean)
        has_pnpc_kws = any(kw in col for kw in ["psatext", "esg", "employeegrade", "employeecategory"] for col in cols_clean)
        is_pnpc_ledger = (has_perno and has_date) or has_pnpc_kws
        if not is_pnpc_ledger:
            raise HTTPException(
                status_code=400,
                detail=f"File {filename} does not appear to be a valid PNPC Daily Attendance sheet (missing required headers like Per No)."
            )
            
    # Check conflicts across all sheets if override is False (to fail-fast and keep backward-compat with test suite)
    if not override:
        all_conflicts = []
        for contents, filename in zip(all_contents, all_filenames):
            try:
                df = parse_spreadsheet_to_df(contents, filename)
                # Pandas Safety
                if df.empty:
                    continue
            except:
                continue
                
            cols = {str(col).lower().replace("_", "").replace(" ", "").replace("/", "").replace(".", "").replace("(", "").replace(")", ""): col for col in df.columns}
            perno_col = next((cols[k] for k in cols if "perno" in k or "persnl" in k or k in ["perno", "per.no", "personnelno", "personnelnumber", "personnel"]), None)
            date_col = next((cols[k] for k in cols if "date" in k or "date" in k or k in ["date", "calendardate", "attendancedate", "logdate"]), None)
            
            if not perno_col or not date_col:
                continue
                
            df["_clean_per_no"] = df[perno_col].astype(str).str.strip()
            df["_clean_per_no"] = df["_clean_per_no"].apply(lambda x: x[:-2] if x.endswith(".0") else x)
            df = df[df["_clean_per_no"].notna() & (df["_clean_per_no"] != "") & (df["_clean_per_no"] != "nan")]
            
            def is_pcu_perno(val_str):
                try:
                    val_int = int(float(val_str))
                    return val_int >= 11102150
                except ValueError:
                    return False
            df = df[df["_clean_per_no"].apply(is_pcu_perno)]
            
            from .pnpc import resolve_date_str
            for _, row in df.iterrows():
                per_no = str(row["_clean_per_no"])
                date_str = resolve_date_str(row[date_col])
                if not date_str:
                    continue
                    
                existing = db.query(StudentAttendanceLedger).filter(
                    StudentAttendanceLedger.per_no == per_no,
                    StudentAttendanceLedger.date == date_str
                ).first()
                
                if existing:
                    student = db.query(Student).filter(Student.per_no == per_no).first()
                    all_conflicts.append({
                        "ticket_no": per_no,
                        "full_name": student.full_name if student else "Registered Student",
                        "quess_batch_no": f"{date_str} (in {filename})"
                    })
                    
        if all_conflicts:
            raise HTTPException(
                status_code=409,
                detail={
                    "error": "Dual re-upload conflict intercepted across files.",
                    "conflicts": all_conflicts,
                    "message": "Previously synchronized records found in database. Choose to cancel or override mutable fields."
                }
            )
            
    # Process files sequentially with file-level isolation
    results = []
    files_processed = 0
    files_successful = 0
    files_failed = 0
    
    for contents, filename in zip(all_contents, all_filenames):
        files_processed += 1
        try:
            # Each file is run in its own transaction (handled by sync_pnpc_attendance internally via db.begin_nested() & db.commit())
            res = sync_pnpc_attendance(
                file_content=contents,
                filename=filename,
                db=db,
                override=override,
                threshold=threshold,
                duplicate_mode=duplicate_mode,
                upload_user=upload_user
            )
            
            results.append(res)
            if res.get("status") == "Success":
                files_successful += 1
                
                # Save to disk permanently as live sheet
                ext = os.path.splitext(filename)[1]
                base_dir = os.path.dirname(os.path.abspath(__file__))
                live_path = os.path.join(base_dir, "..", f"live_pnpc_sheet{ext}")
                try:
                    with open(live_path, "wb") as f:
                        f.write(contents)
                    for other_ext in [".xlsx", ".xls", ".xlsb", ".csv"]:
                        if other_ext != ext:
                            other_path = os.path.join(base_dir, "..", f"live_pnpc_sheet{other_ext}")
                            if os.path.exists(other_path):
                                os.remove(other_path)
                except Exception as e:
                    print(f"ERROR saving live sheet: {e}")
            else:
                files_failed += 1
                
        except Exception as e:
            files_failed += 1
            import traceback
            from .pnpc import log_ingestion_error, save_failed_history
            log_ingestion_error(db, filename, e)
            save_failed_history(db, filename, 0, str(e), upload_user)
            results.append({
                "success": False,
                "filename": filename,
                "rows_read": 0,
                "rows_inserted": 0,
                "rows_updated": 0,
                "rows_skipped": 0,
                "duplicate_rows": 0,
                "validation_errors": [str(e)],
                "status": "Failed",
                "reason": f"Unhandled error: {str(e)}"
            })
            
    return {
        "success": True,
        "total_files_uploaded": len(files),
        "files_processed": [
            {
                "filename": res.get("filename"),
                "records_processed": res.get("rows_inserted", 0) + res.get("rows_updated", 0),
                "status": res.get("status"),
                "reason": res.get("reason"),
                "rows_read": res.get("rows_read", 0),
                "rows_inserted": res.get("rows_inserted", 0),
                "rows_updated": res.get("rows_updated", 0),
                "rows_skipped": res.get("rows_skipped", 0),
                "duplicate_rows": res.get("duplicate_rows", 0),
                "validation_errors": res.get("validation_errors", [])
            }
            for res in results
        ],
        "files_successful": files_successful,
        "files_failed": files_failed,
        "files_skipped": 0,
        "records_processed": sum((res.get("rows_inserted", 0) + res.get("rows_updated", 0)) for res in results),
        "skipped_rows": sum(res.get("rows_skipped", 0) for res in results),
        "details": results,
        "layer": "Daily Attendance Ledger (Multiple Files)"
    }

# Legacy route mapped for backwards compatibility
@app.post("/api/v1/admissions/sync")
def legacy_sync_admissions(file: UploadFile = File(...), override: bool = Query(False), db: Session = Depends(get_db)):
    return sync_universal_spreadsheet(file=file, override=override, db=db)

# Core Admission Upload Route mapped to universal sync
@app.post("/api/v1/admissions/upload")
def admissions_upload_spreadsheet(
    file: UploadFile = File(...),
    override: bool = Query(False, description="Flag to force override and update mutable fields in database"),
    db: Session = Depends(get_db)
):
    return sync_universal_spreadsheet(file=file, override=override, db=db)

# Legacy route mapped for backwards compatibility
@app.post("/api/v1/attendance/sync")
def legacy_sync_attendance(file: UploadFile = File(...), db: Session = Depends(get_db)):
    return sync_universal_spreadsheet(file=file, override=True, db=db)

@app.put("/api/v1/students/update")
def update_student_profile(
    ticket_no: str = Query(..., description="Unique student ticket identifier to update"),
    full_name: Optional[str] = Query(None, description="Update name"),
    status: Optional[str] = Query(None, description="Update operational status"),
    quess_batch_no: Optional[str] = Query(None, description="Update batch"),
    qualification_education: Optional[str] = Query(None, description="Update qualification"),
    db: Session = Depends(get_db)
):
    """
    Explicit RESTful PUT gate to modify existing student mutable relational fields.
    """
    student = db.query(Student).filter(Student.ticket_no == ticket_no.strip()).first()
    if not student:
        raise HTTPException(status_code=404, detail=f"Student T-No {ticket_no} not registered in database.")
        
    if full_name:
        student.full_name = full_name.strip()
    if status:
        student.status = status.strip()
        
    if student.academics:
        if quess_batch_no:
            student.academics.quess_batch_no = quess_batch_no.strip()
        if qualification_education:
            student.academics.qualification_education = qualification_education.strip()
            
    db.commit()
    return {"success": True, "message": f"Student T-No {ticket_no} synchronized updates executed."}

@app.get("/api/v1/students/search-card", response_model=List[StudentResponse])
def search_students_card(
    query_str: Optional[str] = Query(None, description="Composite scan lookup bar matching Quess Batch, Ticket, or Full Name"),
    qualification_education: Optional[str] = Query(None, description="Filter operational category: 12th vs ITI"),
    trade_stream_branch: Optional[str] = Query(None, description="Filter operational category: Trade/Stream branch"),
    admission_status: Optional[str] = Query(None, description="Filter operational category: Pending vs Confirmed"),
    document_delinquency: Optional[str] = Query(None, description="Filter LC/Identity paperwork status: Pending vs Submitted vs Missing"),
    db: Session = Depends(get_db)
):
    """
    TRIPLE-ATTRIBUTE SEARCH ROUTER & MULTI-FEATURE QUERY GATEWAY.
    Executes prefix and partial matching scan lookups across ticket_no, quess_batch_no, or full_name.
    """
    query = db.query(Student).outerjoin(AdmissionAcademic).outerjoin(Compliance).outerjoin(Finance)
    
    # 1. COMPOSITE KEY INDEX LOOKUP (Batch, Ticket, Name, Per No)
    if query_str and query_str.strip():
        term = query_str.strip()
        upper_term = term.upper()
        
        if upper_term.startswith("T-"):
            query = query.filter(Student.ticket_no == term)
        elif upper_term.startswith("B-"):
            query = query.filter(AdmissionAcademic.quess_batch_no.ilike(f"%{term}%"))
        else:
            query = query.filter(
                or_(
                    Student.per_no == term,
                    Student.ticket_no == term,
                    Student.full_name.ilike(f"%{term}%")
                )
            )

    # 2. MULTI-FEATURE COMPONENT FILTERING
    if qualification_education:
        if "12th" in qualification_education:
            query = query.filter(AdmissionAcademic.qualification_education.ilike("%12th%"))
        else:
            query = query.filter(AdmissionAcademic.qualification_education == qualification_education)
        
    if trade_stream_branch:
        query = query.filter(AdmissionAcademic.stream_branch.ilike(f"%{trade_stream_branch}%"))
        
    if admission_status:
        if admission_status.lower() in ["completed", "confirmed"]:
            query = query.filter(Compliance.admission_status.in_(["Confirmed", "Completed"]))
        elif admission_status.lower() in ["pending", "process pending"]:
            query = query.filter(Compliance.admission_status.in_(["Pending", "Provisional"]))
        else:
            query = query.filter(Compliance.admission_status == admission_status)
        
    if document_delinquency:
        if document_delinquency.lower() in ["pending", "lc_pending"]:
            query = query.filter(Compliance.is_lc_submitted == False)
        elif document_delinquency.lower() in ["submitted", "lc_submitted"]:
            query = query.filter(Compliance.is_lc_submitted == True)
        elif document_delinquency.lower() == "missing":
            query = query.filter(
                or_(
                    Compliance.is_lc_submitted == False,
                    Compliance.pending_documents_array != None
                )
            )

    return query.order_by(Student.full_name).all()

# Legacy query alias
@app.get("/api/v1/students/query", response_model=List[StudentResponse])
def legacy_query(query_str: Optional[str] = Query(None), db: Session = Depends(get_db)):
    return search_students_card(query_str=query_str, db=db)

@app.get("/api/v1/attendance/export")
def export_attendance_matrix_report(
    ticket_no: Optional[str] = Query(None, description="Filter for specific student ticket"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    shift: Optional[str] = Query(None),
    workplace: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    export_type: str = Query("excel", description="excel or pdf"),
    db: Session = Depends(get_db)
):
    """
    DEEP MULTI-ATTRIBUTE EXPORT UTILITY.
    Applies search filter scopes dynamically, and compiles either a pivoted
    Excel spreadsheet matrix or a color-coded, tabular ReportLab PDF print layout.
    """
    query = db.query(StudentAttendanceLedger).join(Student, StudentAttendanceLedger.student_id == Student.student_id)
    
    # Dynamic segmentation filters
    if ticket_no:
        query = query.filter(StudentAttendanceLedger.ticket_no == ticket_no)
    if start_date:
        query = query.filter(StudentAttendanceLedger.date >= start_date)
    if end_date:
        query = query.filter(StudentAttendanceLedger.date <= end_date)
    if shift:
        query = query.filter(StudentAttendanceLedger.shift == shift)
    if workplace:
        query = query.filter(
            or_(
                StudentAttendanceLedger.shop_floor.ilike(f"%{workplace}%"),
                StudentAttendanceLedger.cost_centre_text.ilike(f"%{workplace}%")
            )
        )
    if status:
        query = query.filter(StudentAttendanceLedger.status == status)

    logs = query.order_by(StudentAttendanceLedger.date).all()
    
    if not logs:
        raise HTTPException(status_code=404, detail="No active daily PNPC attendance logs matching filters were found.")

    if export_type.lower() == "pdf":
        output = generate_pdf_report(logs)
        return StreamingResponse(
            output,
            media_type="application/pdf",
            headers={"Content-Disposition": "attachment; filename=PNPC_Attendance_Segment_Report.pdf"}
        )
        
    else:
        # --- GENERATE EXCEL PIVOT MATRIX ---
        data = []
        for log in logs:
            name = log.student.full_name if log.student else "Registered Student"
            data.append({
                "Ticket No": log.ticket_no,
                "Student Name": name,
                "Date": log.date,
                "Status": log.status,
                "Shift": log.shift or "Regular",
                "Workplace": log.shop_floor or "Shop Floor"
            })
            
        df = pd.DataFrame(data)
        
        pivot_df = df.pivot_table(
            index=["Ticket No", "Student Name", "Workplace"],
            columns="Date",
            values="Status",
            aggfunc="first"
        ).fillna("Absent")
        
        pivot_df = pivot_df.reset_index()
        
        output = io.BytesIO()
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            pivot_df.to_excel(writer, sheet_name="Filtered Ledger Matrix", index=False)
            
        output.seek(0)
        
        return StreamingResponse(
            output,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": "attachment; filename=PNPC_Attendance_Ledger_Matrix.xlsx"}
        )

# Support legacy export-sheet route
@app.get("/api/v1/attendance/export-sheet")
def export_sheet_legacy(db: Session = Depends(get_db)):
    return export_attendance_matrix_report(db=db, export_type="excel")

@app.get("/api/v1/samples/download/layerA")
def download_layer_a_sample():
    from .generate_samples import create_sample_layer_a_xlsx
    buf = create_sample_layer_a_xlsx()
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=sample_source_layerA_induction.xlsx"}
    )

@app.get("/api/v1/samples/download/layerB")
def download_layer_b_sample():
    from .generate_samples import create_sample_layer_b_xlsx
    buf = create_sample_layer_b_xlsx()
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=sample_source_layerB_compliance.xlsx"}
    )

@app.get("/api/v1/samples/download/layerC")
def download_layer_c_sample():
    from .generate_samples import create_sample_layer_c_xlsx
    buf = create_sample_layer_c_xlsx()
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=sample_source_layerC_attendance.xlsx"}
    )

@app.get("/api/v1/attendance/upload-history")
def get_upload_history(
    status: Optional[str] = Query(None, description="Filter by upload status (Success or Failed)"),
    filename: Optional[str] = Query(None, description="Search term for filename"),
    upload_user: Optional[str] = Query(None, description="Search term for uploading user"),
    page: int = Query(1, ge=1, description="Page number for pagination"),
    limit: int = Query(10, ge=1, description="Number of items per page"),
    db: Session = Depends(get_db)
):
    query = db.query(AttendanceUploadHistory)
    
    if status:
        query = query.filter(AttendanceUploadHistory.upload_status == status)
    if filename:
        query = query.filter(AttendanceUploadHistory.filename.ilike(f"%{filename}%"))
    if upload_user:
        query = query.filter(AttendanceUploadHistory.upload_user.ilike(f"%{upload_user}%"))
        
    total = query.count()
    offset = (page - 1) * limit
    history = query.order_by(AttendanceUploadHistory.upload_timestamp.desc()).offset(offset).limit(limit).all()
    
    import math
    pages = math.ceil(total / limit) if limit > 0 else 0
    
    return {
        "total": total,
        "page": page,
        "limit": limit,
        "pages": pages,
        "items": [
            {
                "id": h.id,
                "upload_timestamp": h.upload_timestamp,
                "filename": h.filename,
                "rows_processed": h.rows_processed,
                "rows_matched": h.rows_matched,
                "rows_inserted": getattr(h, "rows_inserted", 0),
                "rows_updated": getattr(h, "rows_updated", 0),
                "rows_skipped": h.rows_skipped,
                "upload_status": h.upload_status,
                "upload_user": getattr(h, "upload_user", "System Admin"),
                "failure_reason": getattr(h, "failure_reason", "")
            }
            for h in history
        ]
    }


@app.get("/api/v1/attendance/ingestion-logs")
def get_ingestion_logs(
    filename: Optional[str] = Query(None, description="Filter by filename"),
    page: int = Query(1, ge=1, description="Page number for pagination"),
    limit: int = Query(10, ge=1, description="Number of items per page"),
    db: Session = Depends(get_db)
):
    query = db.query(IngestionErrorLog)
    if filename:
        query = query.filter(IngestionErrorLog.filename.ilike(f"%{filename}%"))
        
    total = query.count()
    offset = (page - 1) * limit
    logs = query.order_by(IngestionErrorLog.timestamp.desc()).offset(offset).limit(limit).all()
    
    import math
    pages = math.ceil(total / limit) if limit > 0 else 0
    
    return {
        "total": total,
        "page": page,
        "limit": limit,
        "pages": pages,
        "items": [
            {
                "id": l.id,
                "filename": l.filename,
                "exception_type": l.exception_type,
                "exception_message": l.exception_message,
                "full_traceback": l.full_traceback,
                "timestamp": l.timestamp
            }
            for l in logs
        ]
    }

@app.get("/api/v1/attendance/analytics")
def get_attendance_analytics(db: Session = Depends(get_db)):
    total_students = db.query(Student).count()
    active_students = db.query(Student).filter(Student.status == "Active").count()
    eligible_count = db.query(Finance).filter(Finance.attendance_payout_eligible == True).count()
    
    latest_log = db.query(StudentAttendanceLedger).order_by(StudentAttendanceLedger.date.desc()).first()
    latest_date = latest_log.date if latest_log else None
    
    presents_latest = 0
    absents_latest = 0
    if latest_date:
        presents_latest = db.query(StudentAttendanceLedger).filter(
            StudentAttendanceLedger.date == latest_date,
            StudentAttendanceLedger.status == "Present"
        ).count()
        absents_latest = db.query(StudentAttendanceLedger).filter(
            StudentAttendanceLedger.date == latest_date,
            StudentAttendanceLedger.status == "Absent"
        ).count()
        
    # Batch-wise metrics
    batch_metrics = {}
    students = db.query(Student).all()
    for s in students:
        batch = s.academics.quess_batch_no if s.academics else "Unassigned"
        if batch not in batch_metrics:
            batch_metrics[batch] = {"total": 0, "present": 0, "absent": 0}
        batch_metrics[batch]["total"] += 1
        
        p_count = db.query(StudentAttendanceLedger).filter(
            StudentAttendanceLedger.student_id == s.student_id,
            StudentAttendanceLedger.status == "Present"
        ).count()
        a_count = db.query(StudentAttendanceLedger).filter(
            StudentAttendanceLedger.student_id == s.student_id,
            StudentAttendanceLedger.status == "Absent"
        ).count()
        batch_metrics[batch]["present"] += p_count
        batch_metrics[batch]["absent"] += a_count
        
    batch_list = []
    for batch, m in batch_metrics.items():
        total_logs = m["present"] + m["absent"]
        rate = round((m["present"] / total_logs) * 100, 2) if total_logs > 0 else 0.0
        batch_list.append({
            "batch": batch,
            "student_count": m["total"],
            "attendance_rate": rate,
            "presents": m["present"],
            "absents": m["absent"]
        })
        
    # District-wise metrics
    district_metrics = {}
    for s in students:
        district = s.district or "Unknown"
        if district not in district_metrics:
            district_metrics[district] = {"total": 0, "present": 0, "absent": 0}
        district_metrics[district]["total"] += 1
        
        p_count = db.query(StudentAttendanceLedger).filter(
            StudentAttendanceLedger.student_id == s.student_id,
            StudentAttendanceLedger.status == "Present"
        ).count()
        a_count = db.query(StudentAttendanceLedger).filter(
            StudentAttendanceLedger.student_id == s.student_id,
            StudentAttendanceLedger.status == "Absent"
        ).count()
        district_metrics[district]["present"] += p_count
        district_metrics[district]["absent"] += a_count
        
    district_list = []
    for dist, m in district_metrics.items():
        total_logs = m["present"] + m["absent"]
        rate = round((m["present"] / total_logs) * 100, 2) if total_logs > 0 else 0.0
        district_list.append({
            "district": dist,
            "student_count": m["total"],
            "attendance_rate": rate,
            "presents": m["present"],
            "absents": m["absent"]
        })
        
    # Workplace/Shop floor distribution
    workplaces = db.query(
        StudentAttendanceLedger.shop_floor,
        StudentAttendanceLedger.status
    ).all()
    workplace_metrics = {}
    for wp, status in workplaces:
        wp_name = wp or "Unknown Shop Floor"
        if wp_name not in workplace_metrics:
            workplace_metrics[wp_name] = {"present": 0, "absent": 0}
        if status == "Present":
            workplace_metrics[wp_name]["present"] += 1
        else:
            workplace_metrics[wp_name]["absent"] += 1
            
    workplace_list = [
        {
            "workplace": wp,
            "presents": m["present"],
            "absents": m["absent"]
        }
        for wp, m in workplace_metrics.items()
    ]

    # Monthly attendance rate trends
    all_logs = db.query(StudentAttendanceLedger.date, StudentAttendanceLedger.status).all()
    monthly_metrics = {}
    for log_date, status in all_logs:
        if log_date:
            month_str = log_date[:7] # YYYY-MM
            if month_str not in monthly_metrics:
                monthly_metrics[month_str] = {"present": 0, "absent": 0}
            if status == "Present":
                monthly_metrics[month_str]["present"] += 1
            else:
                monthly_metrics[month_str]["absent"] += 1
                
    monthly_list = sorted([
        {
            "month": m_str,
            "presents": m["present"],
            "absents": m["absent"],
            "attendance_rate": round((m["present"] / (m["present"] + m["absent"])) * 100, 2) if (m["present"] + m["absent"]) > 0 else 0.0
        }
        for m_str, m in monthly_metrics.items()
    ], key=lambda x: x["month"])
    
    return {
        "total_students": total_students,
        "active_students": active_students,
        "payout_eligible_count": eligible_count,
        "latest_date": latest_date,
        "presents_latest": presents_latest,
        "absents_latest": absents_latest,
        "batch_metrics": batch_list,
        "district_metrics": district_list,
        "workplace_metrics": workplace_list,
        "monthly_metrics": monthly_list
    }


# ==============================================================
# ADMINISTRATIVE DATA RESET & DYNAMIC REMAPPING ENDPOINTS
# ==============================================================

class ResetPayload(BaseModel):
    targets: List[str]

class SaveMappingPayload(BaseModel):
    name: str
    mapping_type: str
    sheet_name: Optional[str] = None
    mapping_json: Dict[str, str]

def detect_column_types(df: pd.DataFrame) -> Dict[str, str]:
    types = {}
    for col in df.columns:
        non_null = df[col].dropna()
        if non_null.empty:
            types[str(col)] = "String"
            continue
        sample_val = non_null.iloc[0]
        if isinstance(sample_val, (int, float, pd.Int64Dtype)):
            types[str(col)] = "Number"
        elif isinstance(sample_val, (bool, getattr(pd, "BooleanDtype", bool))):
            types[str(col)] = "Boolean"
        elif isinstance(sample_val, pd.Timestamp) or "date" in str(col).lower():
            types[str(col)] = "Date"
        else:
            types[str(col)] = "String"
    return types

def suggest_mappings_for_columns(columns: List[str], mapping_type: str) -> Dict[str, str]:
    suggestions = {}
    normalized_cols = {str(col).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", ""): str(col) for col in columns}
    
    targets = {}
    if mapping_type == "student_master":
        targets = {
            "per_no": ["perno", "per.no", "personnel", "personnelnumber", "per_no", "employeeid", "empid"],
            "ticket_no": ["ticket", "ticketno", "ticket_no"],
            "full_name": ["fullname", "name", "studentname", "full_name", "candidate", "candidatename"],
            "gender": ["gender", "sex"],
            "dob": ["dob", "dateofbirth", "birth", "birthdate"],
            "contact_no": ["contact", "phone", "mobile", "contactno", "mobileno"],
            "email": ["email", "mail", "emailaddress"],
            "address": ["address", "permanentaddress", "localaddress"],
            "district": ["district", "dist"],
            "state": ["state", "st"],
            "pincode": ["pincode", "pin", "zip", "zipcode"],
            "father_name": ["father", "fathername"],
            "mother_name": ["mother", "mothername"],
            "last_name": ["lastname", "surname", "sirname"],
            "religion": ["religion"],
            "cast_category": ["category", "cast", "caste", "castcategory"],
            "blood_group": ["blood", "bloodgroup"],
            "mother_tongue": ["mothertongue", "monthertounge"],
            "marital_status": ["marital", "maritalstatus"],
            "quess_batch_no": ["quess", "quessbatch", "batch", "batchno", "quessbatchno"],
            "qualification_education": ["qualification", "education"],
            "date_of_joining": ["joining", "dateofjoining", "doj"],
            "date_of_admission": ["admission", "dateofadmission", "doa"],
            "stream_branch": ["stream", "branch", "trade"],
            "tenth_percentage": ["tenth", "10th", "ssc"],
            "twelfth_iti_percentage": ["twelfth", "12th", "iti", "hsc"],
            "prior_institute": ["prior", "institute", "school", "college"],
            "enrollment_gaps": ["gap", "gaps", "enrollmentgaps"],
            "sr_no": ["srno", "serial", "sno"],
            "prn": ["prn"],
            "medical_no": ["medicalno", "medical"],
            "apprentice_no": ["apprentice", "apprenticeno"]
        }
    elif mapping_type == "compliance":
        targets = {
            "per_no": ["perno", "per.no", "personnel", "personnelnumber", "per_no", "employeeid", "empid"],
            "is_lc_submitted": ["lc", "leavingcertificate", "lcsubmitted"],
            "pending_documents_array": ["pending", "missing", "documents"],
            "admission_status": ["status", "admissionstatus"],
            "bank_name": ["bank", "bankname"],
            "account_no": ["account", "accountno", "bankaccount"],
            "ifsc_code": ["ifsc", "ifsccode"]
        }
    elif mapping_type == "attendance":
        targets = {
            "per_no": ["perno", "per.no", "personnel", "personnelnumber", "per_no", "employeeid", "empid"],
            "date": ["date", "logdate", "attendancedate"],
            "status": ["status", "remarks", "remark", "attendance", "remarksattendancestatus"],
            "shift": ["shift", "rostshift"],
            "in_time": ["intime", "punchin", "in"],
            "out_time": ["outtime", "punchout", "out"],
            "total_hours": ["totalhours", "hours", "duration"],
            "remarks": ["remarks", "remark"],
            "employee_grade": ["grade", "employeegrade"],
            "psa": ["psa"],
            "psa_text": ["psatext"],
            "cost_centre": ["costcentre", "cost_centre"]
        }

    for target_key, patterns in targets.items():
        found = False
        for pat in patterns:
            if pat in normalized_cols:
                suggestions[target_key] = normalized_cols[pat]
                found = True
                break
        if found:
            continue
        for pat in patterns:
            for norm_key, original_col in normalized_cols.items():
                if pat in norm_key or norm_key in pat:
                    suggestions[target_key] = original_col
                    found = True
                    break
            if found:
                break
    return suggestions

@app.post("/api/v1/admin/reset")
def reset_database_data(payload: ResetPayload, db: Session = Depends(get_db)):
    targets = payload.targets
    try:
        if "attendance" in targets:
            db.execute(text("DELETE FROM Student_Attendance_Ledger"))
        if "history" in targets:
            db.execute(text("DELETE FROM attendance_upload_history"))
        if "errors" in targets:
            db.execute(text("DELETE FROM ingestion_error_logs"))
        if "mappings" in targets:
            db.execute(text("DELETE FROM dynamic_mappings"))
        if "samples" in targets:
            db.execute(text("DELETE FROM compliance"))
            db.execute(text("DELETE FROM finance"))
            db.execute(text("DELETE FROM admissions_academics"))
            db.execute(text("DELETE FROM Student_Attendance_Ledger"))
            db.execute(text("DELETE FROM students"))
        db.commit()
        return {"success": True, "message": f"Successfully reset targets: {', '.join(targets)}"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Reset operation failed: {str(e)}")

@app.post("/api/v1/mapping/analyze")
def analyze_spreadsheet_mapping(
    mapping_type: str = Query(..., description="Target mapping model: 'student_master', 'compliance', or 'attendance'"),
    sheet_name: Optional[str] = Query(None, description="Specific sheet to analyze"),
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    try:
        contents = file.file.read()
        file_path = os.path.join("/tmp", file.filename) if os.path.exists("/tmp") else file.filename
        
        # Write temporarily inside workspace or tmp
        temp_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "temp_uploads")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, file.filename)
        
        with open(temp_path, "wb") as f:
            f.write(contents)
            
        # Parse sheet names
        sheets = []
        if file.filename.endswith(".csv"):
            df = pd.read_csv(temp_path)
            sheets = ["Default"]
        else:
            xls = pd.ExcelFile(temp_path)
            sheets = xls.sheet_names
            selected = sheet_name if sheet_name in sheets else sheets[0]
            df = pd.read_excel(xls, sheet_name=selected)

        # Cleanup temp file
        if os.path.exists(temp_path):
            os.remove(temp_path)

        columns = [str(c) for c in df.columns]
        data_types = detect_column_types(df)
        suggestions = suggest_mappings_for_columns(columns, mapping_type)

        # Clean sample rows to avoid NaN issues in JSON responses
        sample_rows_raw = df.head(3).to_dict(orient="records")
        sample_rows = []
        for row in sample_rows_raw:
            cleaned_row = {}
            for k, v in row.items():
                if pd.isna(v):
                    cleaned_row[str(k)] = None
                else:
                    cleaned_row[str(k)] = v
            sample_rows.append(cleaned_row)

        return {
            "success": True,
            "filename": file.filename,
            "sheets": sheets,
            "columns": columns,
            "data_types": data_types,
            "suggestions": suggestions,
            "sample_rows": sample_rows
        }
    except Exception as e:
        import traceback
        print(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"Analysis failed: {str(e)}")

@app.post("/api/v1/mapping/save")
def save_mapping_configuration(payload: SaveMappingPayload, db: Session = Depends(get_db)):
    from datetime import datetime
    try:
        # Get highest version for this mapping_type
        highest = db.query(DynamicMapping).filter(DynamicMapping.mapping_type == payload.mapping_type).order_by(DynamicMapping.version.desc()).first()
        next_ver = (highest.version + 1) if highest else 1
        
        # Set all other mappings of this type as inactive
        db.query(DynamicMapping).filter(DynamicMapping.mapping_type == payload.mapping_type).update({"is_active": False})
        
        new_mapping = DynamicMapping(
            version=next_ver,
            name=payload.name,
            mapping_type=payload.mapping_type,
            sheet_name=payload.sheet_name,
            mapping_json=payload.mapping_json,
            created_at=datetime.utcnow().isoformat(),
            is_active=True
        )
        db.add(new_mapping)
        db.commit()
        db.refresh(new_mapping)
        return {
            "success": True,
            "message": f"Saved mapping version {next_ver} for type {payload.mapping_type}.",
            "mapping": {
                "id": new_mapping.id,
                "version": new_mapping.version,
                "name": new_mapping.name,
                "mapping_type": new_mapping.mapping_type,
                "is_active": new_mapping.is_active
            }
        }
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Save mapping failed: {str(e)}")

@app.get("/api/v1/mapping/list")
def list_mappings(mapping_type: Optional[str] = None, db: Session = Depends(get_db)):
    try:
        query = db.query(DynamicMapping)
        if mapping_type:
            query = query.filter(DynamicMapping.mapping_type == mapping_type)
        mappings = query.order_by(DynamicMapping.version.desc()).all()
        return [{
            "id": m.id,
            "version": m.version,
            "name": m.name,
            "mapping_type": m.mapping_type,
            "sheet_name": m.sheet_name,
            "mapping_json": m.mapping_json,
            "created_at": m.created_at,
            "is_active": m.is_active
        } for m in mappings]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"List mappings failed: {str(e)}")

@app.post("/api/v1/mapping/set-active/{mapping_id}")
def set_active_mapping(mapping_id: int, db: Session = Depends(get_db)):
    try:
        m = db.query(DynamicMapping).filter(DynamicMapping.id == mapping_id).first()
        if not m:
            raise HTTPException(status_code=404, detail="Mapping not found")
            
        db.query(DynamicMapping).filter(DynamicMapping.mapping_type == m.mapping_type).update({"is_active": False})
        m.is_active = True
        db.commit()
        return {"success": True, "message": f"Mapping version {m.version} is now active."}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Set active mapping failed: {str(e)}")


# Force Uvicorn daemon hot-reload for database descriptor update

