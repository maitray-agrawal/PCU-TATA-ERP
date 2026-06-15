import io
import os
import re
import pandas as pd
from datetime import datetime
from typing import Optional, Tuple
from sqlalchemy.orm import Session
from .models import Student, StudentAttendanceLedger, AttendanceUploadHistory, IngestionErrorLog


def clean_cell_str(val) -> str:
    if pd.isna(val):
        return None
    s = str(val).strip()
    if s.lower() in ["nan", "none", "nil", "null", "nan.0", "-"]:
        return None
    return s


def reframe_dataframe_headers(df: pd.DataFrame) -> pd.DataFrame:
    """
    Checks if the columns of df contain the required keys.
    If not, searches the first 10 rows for headers and reframes.
    """
    cols_clean = [str(c).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", "") for c in df.columns]
    has_perno = any("perno" in col or "persnl" in col for col in cols_clean)
    has_date = any("date" in col and not any(kw in col for kw in ["joining", "admission", "birth", "dob"]) for col in cols_clean)
    if has_perno and has_date:
        return df
        
    for i in range(min(10, len(df))):
        row_vals = [str(val).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", "") for val in df.iloc[i]]
        has_id = any("perno" in val or "persnl" in val for val in row_vals)
        has_date = any("date" in val and not any(kw in val for kw in ["joining", "admission", "birth", "dob"]) for val in row_vals)
        if has_id and has_date:
            new_headers = df.iloc[i].tolist()
            new_data = df.iloc[i+1:].copy()
            new_data.columns = new_headers
            new_data.reset_index(drop=True, inplace=True)
            return new_data
            
    return df


def parse_spreadsheet_to_df(contents: bytes, filename: str, sheet_name: str = None) -> pd.DataFrame:
    """
    Parses any spreadsheet (.xlsx, .xls, .xlsb, .csv) and discovers the correct sheet.
    """
    if filename.endswith(".csv"):
        return pd.read_csv(io.BytesIO(contents))
        
    elif filename.endswith(".xlsb"):
        try:
            import pyxlsb
        except ImportError:
            raise ImportError("XLSB format requires pyxlsb library.")
            
        with pyxlsb.open_workbook(io.BytesIO(contents)) as wb:
            selected_sheet_name = sheet_name
            if not selected_sheet_name:
                for s_name in wb.sheets:
                    try:
                        with wb.get_sheet(s_name) as sheet:
                            row_generator = sheet.rows()
                            for _ in range(10):
                                try: row = next(row_generator)
                                except StopIteration: break
                                row_vals = [str(cell.v).lower().replace(" ", "") if cell.v is not None else "" for cell in row]
                                if any("perno" in v for v in row_vals) and any("date" in v for v in row_vals):
                                    selected_sheet_name = s_name
                                    break
                            if selected_sheet_name: break
                    except: continue
                if not selected_sheet_name and wb.sheets:
                    selected_sheet_name = wb.sheets[0]
            
            if not selected_sheet_name: return pd.DataFrame()
                
            with wb.get_sheet(selected_sheet_name) as sheet:
                all_rows = list(sheet.rows())
        
        if not all_rows: return pd.DataFrame()
        
        header_idx = 0
        for idx, row in enumerate(all_rows[:10]):
            row_vals = [str(cell.v).lower().replace(" ", "") if cell.v is not None else "" for cell in row]
            if any("perno" in v for v in row_vals) and any("date" in v for v in row_vals):
                header_idx = idx
                break
                
        headers = [r.v for r in all_rows[header_idx]]
        data = [[r.v for r in row] for row in all_rows[header_idx + 1:]]
        return pd.DataFrame(data, columns=headers)
        
    else:
        dict_dfs = pd.read_excel(io.BytesIO(contents), sheet_name=None)
        if sheet_name and sheet_name in dict_dfs:
            return reframe_dataframe_headers(dict_dfs[sheet_name])
            
        for _, df in dict_dfs.items():
            reframed = reframe_dataframe_headers(df)
            cols_clean = [str(c).lower().replace(" ", "") for c in reframed.columns]
            if any("perno" in c for c in cols_clean) and any("date" in c for c in cols_clean):
                return reframed
                
        return reframe_dataframe_headers(next(iter(dict_dfs.values())))


def resolve_pa_status(raw_status) -> str:
    if raw_status is None or (isinstance(raw_status, float) and pd.isna(raw_status)):
        return "Absent"
    s = str(raw_status).strip().lower()
    if s in ["present", "p", "1", "yes", "true", "x"]:
        return "Present"
    return "Absent"


def resolve_date_str(raw_date) -> Optional[str]:
    if raw_date is None or (isinstance(raw_date, float) and pd.isna(raw_date)):
        return None
    if isinstance(raw_date, (int, float)):
        try:
            from datetime import timedelta
            base = datetime(1899, 12, 30)
            return (base + timedelta(days=int(raw_date))).strftime("%Y-%m-%d")
        except: 
            return None
    date_str = str(raw_date).strip()
    if " " in date_str: 
        date_str = date_str.split(" ")[0]
    if "T" in date_str: 
        date_str = date_str.split("T")[0]
        
    try:
        for fmt in ("%d.%m.%Y", "%d-%m-%Y", "%d/%m/%Y", "%Y-%m-%d"):
            try:
                dt = datetime.strptime(date_str, fmt)
                return dt.strftime("%Y-%m-%d")
            except ValueError:
                continue
    except Exception:
        return None
    return None


def validate_pnpc_row(row, cols_map) -> tuple[bool, str]:
    """Strict validation for PNPC row."""
    per_no = row.get(cols_map['per_no'])
    date_val = row.get(cols_map['date'])
    status_val = row.get(cols_map['status'])

    if pd.isna(per_no) or not str(per_no).strip():
        return False, "Missing Personnel No"
    
    clean_per = str(per_no).strip()
    if clean_per.endswith(".0"): clean_per = clean_per[:-2]
    if not clean_per.isdigit():
        return False, f"Invalid Personnel No format: {per_no}"

    if pd.isna(date_val) or not str(date_val).strip():
        return False, "Missing Date"
    
    # Date validation block
    try:
        resolved_date = resolve_date_str(date_val)
        if not resolved_date:
            raise ValueError()
        parts = [int(p) for p in resolved_date.split("-")]
        from datetime import date
        date(parts[0], parts[1], parts[2])
    except ValueError:
        return False, f"Malformed or non-existent calendar date: '{date_val}'"

    if pd.isna(status_val) or not str(status_val).strip():
        return False, "Missing Attendance Status"

    return True, ""


def validate_row_fields(raw_per_no, raw_name, raw_date, raw_remarks) -> Tuple[bool, str]:
    """
    Validates row fields, ensuring raw_date is a valid calendar date and within cohort bounds.
    """
    try:
        val_int = int(float(str(raw_per_no).strip()))
        if val_int < 11102150:
            return False, f"ID below PCU cohort floor: {raw_per_no}"
    except:
        return False, f"Non-numeric ID: {raw_per_no}"

    if raw_date:
        try:
            resolved_date = resolve_date_str(raw_date)
            if not resolved_date:
                raise ValueError()
            parts = [int(p) for p in resolved_date.split("-")]
            from datetime import date
            date(parts[0], parts[1], parts[2])
        except ValueError:
            return False, f"Malformed or non-existent calendar date: '{raw_date}'"
            
    return True, ""


def sync_pnpc_attendance(
    file_content: bytes,
    filename: str,
    db: Session,
    override: bool = True,
    duplicate_mode: str = "update",
    upload_user: str = "System Admin"
) -> dict:
    """
    Layer B: DAILY PNPC FILE Ingestion.
    STRICT 100% REJECTION POLICY: Hardcoded 0.0 threshold.
    Isolates historical streaming from student demographic mutation.
    CONSTRAIN ATTENDANCE COHORT TRACKING: strictly >= 11102150.
    """
    try:
        df = parse_spreadsheet_to_df(file_content, filename)
        if df.empty:
            raise ValueError("Spreadsheet is empty or could not be parsed.")
    except Exception as e:
        return {"success": False, "error": f"Parse Error: {str(e)}"}

    cols = {str(c).lower().replace(" ", "").replace("_", ""): c for c in df.columns}
    
    mapped_cols = {
        'per_no': next((cols[k] for k in cols if "perno" in k or "persnl" in k), None),
        'date': next((cols[k] for k in cols if "date" in k and not any(kw in k for kw in ["join", "adm", "birth", "dob"])), None),
        'status': next((cols[k] for k in cols if k in ["remarks", "remark", "status", "attendancestatus"]), None),
        'shift': next((cols[k] for k in cols if "shift" in k), None),
        'in_time': next((cols[k] for k in cols if "intime" in k or "punchin" in k), None),
        'out_time': next((cols[k] for k in cols if "outtime" in k or "punchout" in k), None),
        'psa_text': next((cols[k] for k in cols if "psatext" in k), None),
        'eg': next((cols[k] for k in cols if "accesscontrol" in k or k == "eg"), None)
    }

    for key in ['per_no', 'date', 'status']:
        if not mapped_cols[key]:
            return {"success": False, "error": f"Missing required column for {key}"}

    # Intercept duplicate uploads if override is False
    if not override:
        conflicts = []
        for idx, row in df.iterrows():
            is_valid, err = validate_pnpc_row(row, mapped_cols)
            if not is_valid:
                continue
            clean_per_no = str(row[mapped_cols['per_no']]).strip()
            if clean_per_no.endswith(".0"): clean_per_no = clean_per_no[:-2]
            try:
                raw_per_no = int(float(clean_per_no))
            except:
                continue
            if raw_per_no < 11102150:
                continue
            
            date_str = resolve_date_str(row[mapped_cols['date']])
            if not date_str:
                continue
                
            ledger_entry = db.query(StudentAttendanceLedger).filter(
                StudentAttendanceLedger.per_no == clean_per_no,
                StudentAttendanceLedger.date == date_str
            ).first()
            if ledger_entry:
                student = db.query(Student).filter(Student.per_no == clean_per_no).first()
                conflicts.append({
                    "ticket_no": clean_per_no,
                    "full_name": student.full_name if student else "Registered Student",
                    "quess_batch_no": f"{date_str} (in {filename})"
                })
        if conflicts:
            return {
                "success": False,
                "conflict": True,
                "conflicts": conflicts,
                "reason": "Previously synchronized records found in database."
            }

    rows_inserted = 0
    rows_updated = 0
    rows_skipped = 0
    affected_student_ids = set()
    savepoint = db.begin_nested()

    try:
        for idx, row in df.iterrows():
            is_valid, err = validate_pnpc_row(row, mapped_cols)
            if not is_valid:
                raise ValueError(f"Validation failed at row {idx+2}: {err}")

            clean_per_no = str(row[mapped_cols['per_no']]).strip()
            if clean_per_no.endswith(".0"): clean_per_no = clean_per_no[:-2]
            
            # RE-CALIBRATE PCU ENROLLMENT CEILINGS: strictly >= 11102150
            try:
                raw_per_no = int(float(clean_per_no))
            except:
                raise ValueError(f"Structural error: Personnel No '{clean_per_no}' is non-numeric at row {idx+2}")

            if raw_per_no < 11102150:
                rows_skipped += 1
                continue

            student = db.query(Student).filter(Student.per_no == clean_per_no).first()
            if not student:
                # Discard the row to protect database consistency
                rows_skipped += 1
                continue
            affected_student_ids.add(student.student_id)

            date_str = resolve_date_str(row[mapped_cols['date']])
            status = resolve_pa_status(row[mapped_cols['status']])
            
            ledger_entry = db.query(StudentAttendanceLedger).filter(
                StudentAttendanceLedger.per_no == clean_per_no,
                StudentAttendanceLedger.date == date_str
            ).first()

            if ledger_entry:
                if duplicate_mode == "skip":
                    rows_skipped += 1
                    continue
                else:
                    rows_updated += 1
            else:
                ledger_entry = StudentAttendanceLedger(
                    student_id=student.student_id,
                    per_no=clean_per_no,
                    ticket_no=student.ticket_no,
                    date=date_str
                )
                db.add(ledger_entry)
                rows_inserted += 1

            ledger_entry.status = status
            ledger_entry.shift = clean_cell_str(row.get(mapped_cols['shift'])) if mapped_cols['shift'] else None
            ledger_entry.in_time = clean_cell_str(row.get(mapped_cols['in_time'])) if mapped_cols['in_time'] else None
            ledger_entry.out_time = clean_cell_str(row.get(mapped_cols['out_time'])) if mapped_cols['out_time'] else None
            ledger_entry.access_control_group = clean_cell_str(row.get(mapped_cols['eg'])) if mapped_cols['eg'] else None
            ledger_entry.shop_floor = clean_cell_str(row.get(mapped_cols['psa_text'])) or "PNPC"
            ledger_entry.timestamp_logged = datetime.now().isoformat()
            
            db.flush()

        # Recalculate stipend eligibility for affected students
        from .models import Finance
        for sid in affected_student_ids:
            present_count = db.query(StudentAttendanceLedger).filter(
                StudentAttendanceLedger.student_id == sid,
                StudentAttendanceLedger.status == "Present"
            ).count()
            fin = db.query(Finance).filter(Finance.student_id == sid).first()
            if not fin:
                fin = Finance(student_id=sid)
                db.add(fin)
            fin.attendance_payout_eligible = (present_count >= 15)
            db.flush()

        history = AttendanceUploadHistory(
            upload_timestamp=datetime.now().isoformat(),
            filename=filename,
            rows_processed=len(df),
            rows_inserted=rows_inserted,
            rows_updated=rows_updated,
            upload_status="Success",
            upload_user=upload_user
        )
        db.add(history)
        savepoint.commit()
        db.commit()
        return {
            "success": True, 
            "status": "Success",
            "filename": filename,
            "inserted": rows_inserted, 
            "updated": rows_updated,
            "skipped": rows_skipped,
            "rows_inserted": rows_inserted,
            "rows_updated": rows_updated,
            "rows_skipped": rows_skipped,
            "rows_read": len(df),
            "duplicate_rows": rows_updated,
            "validation_errors": [],
            "reason": "All records processed successfully",
            "records_processed": len(df)
        }

    except Exception as e:
        savepoint.rollback()
        db.commit() # Force commit session context to unlock workers instantly
        log_ingestion_error(db, filename, e)
        return {
            "success": False, 
            "status": "Failed",
            "filename": filename,
            "error": f"Transaction Aborted: {str(e)}",
            "reason": f"Transaction Aborted: {str(e)}",
            "rows_read": 0,
            "rows_inserted": 0,
            "rows_updated": 0,
            "rows_skipped": 0,
            "duplicate_rows": 0,
            "validation_errors": [str(e)],
            "records_processed": 0
        }


def log_ingestion_error(db: Session, filename: str, exception: Exception):
    import traceback
    try:
        savepoint = db.begin_nested()
        err_log = IngestionErrorLog(
            filename=filename,
            exception_type=type(exception).__name__,
            exception_message=str(exception),
            full_traceback=traceback.format_exc(),
            timestamp=datetime.now().isoformat()
        )
        db.add(err_log)
        savepoint.commit()
        db.commit()
    except: pass
