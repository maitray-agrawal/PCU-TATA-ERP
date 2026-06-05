import io
import os
import re
import pandas as pd
from datetime import datetime
from sqlalchemy.orm import Session
from .models import Student, StudentAttendanceLedger, Finance, AttendanceUploadHistory, IngestionErrorLog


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
    If not, searches the first 10 rows of df for the headers and reframes the DataFrame.
    """
    cols_clean = [str(c).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", "") for c in df.columns]
    has_perno = any("perno" in col or "persnl" in col or col in ["perno", "per.no", "personnelno", "personnelnumber", "personnel"] for col in cols_clean)
    has_date = any("date" in col and "joining" not in col and "admission" not in col and "birth" not in col and "dob" not in col for col in cols_clean)
    if has_perno and has_date:
        return df
        
    for i in range(min(10, len(df))):
        row_vals = [str(val).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", "") for val in df.iloc[i]]
        has_id = any("perno" in val or "persnl" in val or val in ["perno", "per.no", "personnelno", "personnelnumber", "personnel"] for val in row_vals)
        has_date = any("date" in val and "joining" not in val and "admission" not in val and "birth" not in val and "dob" not in val for val in row_vals)
        if has_id and has_date:
            new_headers = df.iloc[i].tolist()
            new_data = df.iloc[i+1:].copy()
            new_data.columns = new_headers
            new_data.reset_index(drop=True, inplace=True)
            return new_data
            
    return df


def parse_spreadsheet_to_df(contents: bytes, filename: str, sheet_name: str = None) -> pd.DataFrame:
    """
    Parses any spreadsheet (.xlsx, .xls, .xlsb, .csv) and automatically discovers 
    the correct sheet containing PNPC daily attendance records, reframing 
    the header if there are leading title/metadata rows.
    """
    if filename.endswith(".csv"):
        return pd.read_csv(io.BytesIO(contents))
        
    elif filename.endswith(".xlsb"):
        try:
            import pyxlsb
        except ImportError:
            raise ImportError("XLSB format requires pyxlsb library. Please install pyxlsb.")
            
        with pyxlsb.open_workbook(io.BytesIO(contents)) as wb:
            selected_sheet_name = sheet_name
            if not selected_sheet_name or selected_sheet_name not in wb.sheets:
                # Fallback heuristic
                selected_sheet_name = None
                for s_name in wb.sheets:
                    try:
                        with wb.get_sheet(s_name) as sheet:
                            row_generator = sheet.rows()
                            for _ in range(10):  # Check first 10 rows
                                try:
                                    row = next(row_generator)
                                except StopIteration:
                                    break
                                row_vals = [str(cell.v).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", "") if cell.v is not None else "" for cell in row]
                                has_id = any("perno" in val or "persnl" in val or val in ["perno", "per.no", "personnelno", "personnelnumber", "personnel"] for val in row_vals)
                                has_date = any("date" in val and "joining" not in val and "admission" not in val and "birth" not in val and "dob" not in val for val in row_vals)
                                if has_id and has_date:
                                    selected_sheet_name = s_name
                                    break
                            if selected_sheet_name:
                                break
                    except Exception:
                        continue
                if not selected_sheet_name and wb.sheets:
                    selected_sheet_name = wb.sheets[0]
            if not selected_sheet_name:
                return pd.DataFrame()
                
            with wb.get_sheet(selected_sheet_name) as sheet:
                all_rows = list(sheet.rows())
                
        if not all_rows:
            return pd.DataFrame()
            
        header_idx = 0
        if not sheet_name:
            for idx, row in enumerate(all_rows[:10]):
                row_vals = [str(cell.v).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", "") if cell.v is not None else "" for cell in row]
                has_id = any("perno" in val or "persnl" in val or val in ["perno", "per.no", "personnelno", "personnelnumber", "personnel"] for val in row_vals)
                has_date = any("date" in val and "joining" not in val and "admission" not in val and "birth" not in val and "dob" not in val for val in row_vals)
                if has_id and has_date:
                    header_idx = idx
                    break
                
        headers = [r.v for r in all_rows[header_idx]]
        data = [[r.v for r in row] for row in all_rows[header_idx + 1:]]
        return pd.DataFrame(data, columns=headers)
        
    else: # .xlsx or .xls
        dict_dfs = pd.read_excel(io.BytesIO(contents), sheet_name=None)
        selected_df = None
        if sheet_name and sheet_name in dict_dfs:
            return reframe_dataframe_headers(dict_dfs[sheet_name])
            
        for s_name, df in dict_dfs.items():
            reframed = reframe_dataframe_headers(df)
            cols_clean = [str(c).lower().replace("_", "").replace(" ", "").replace(".", "").replace("/", "") for c in reframed.columns]
            has_perno = any("perno" in col or "persnl" in col or col in ["perno", "per.no", "personnelno", "personnelnumber", "personnel"] for col in cols_clean)
            has_date = any("date" in col and "joining" not in col and "admission" not in col and "birth" not in col and "dob" not in col for col in cols_clean)
            if has_perno and has_date:
                selected_df = reframed
                break
                
        if selected_df is None:
            first_key = list(dict_dfs.keys())[0]
            selected_df = reframe_dataframe_headers(dict_dfs[first_key])
            
        return selected_df


def normalize_pnpc_columns(columns):
    return {
        str(col).lower()
        .replace("_", "")
        .replace(" ", "")
        .replace("/", "")
        .replace(".", "")
        .replace("(", "")
        .replace(")", ""): col
        for col in columns
    }


def resolve_pa_status(raw_status) -> str:
    """
    Resolves the attendance status (Present/Absent).
    """
    if raw_status is None or (isinstance(raw_status, float) and pd.isna(raw_status)):
        return "Absent"
    s = str(raw_status).strip().lower()
    if s in ["present", "p", "1", "yes", "true", "x"]:
        return "Present"
    return "Absent"


def resolve_date_str(raw_date) -> str:
    if raw_date is None or (isinstance(raw_date, float) and pd.isna(raw_date)):
        return None
    if isinstance(raw_date, (int, float)):
        try:
            from datetime import timedelta
            base = datetime(1899, 12, 30)
            return (base + timedelta(days=int(raw_date))).strftime("%Y-%m-%d")
        except Exception:
            return str(raw_date)
    date_str = str(raw_date).strip()
    if " " in date_str:
        date_str = date_str.split(" ")[0]
    if "T" in date_str:
        date_str = date_str.split("T")[0]
        
    for fmt in ("%d.%m.%Y", "%d-%m-%Y", "%d/%m/%Y", "%Y-%m-%d"):
        try:
            dt = datetime.strptime(date_str, fmt)
            return dt.strftime("%Y-%m-%d")
        except ValueError:
            continue
    return date_str


def resolve_time_str(raw_time) -> str:
    if raw_time is None or (isinstance(raw_time, float) and pd.isna(raw_time)):
        return None
    if isinstance(raw_time, (int, float)):
        try:
            total_seconds = int(round(raw_time * 86400))
            hours = total_seconds // 3600
            minutes = (total_seconds % 3600) // 60
            hours = min(max(0, hours), 23)
            minutes = min(max(0, minutes), 59)
            return f"{hours:02d}:{minutes:02d}"
        except Exception:
            pass
    time_str = str(raw_time).strip()
    if not time_str or time_str.lower() in ["nan", "none", "nil", "-"]:
        return None
    try:
        for fmt in ("%I:%M %p", "%I:%M%p", "%H:%M:%S", "%H:%M"):
            try:
                dt = datetime.strptime(time_str, fmt)
                return dt.strftime("%H:%M")
            except ValueError:
                continue
    except Exception:
        pass
    return time_str


def sync_pnpc_attendance(
    file_content: bytes,
    filename: str,
    db: Session,
    override: bool = True,
    threshold: float = 0.20,
    duplicate_mode: str = "update",
    upload_user: str = "System Admin"
) -> dict:
    """
    Parses a PNPC daily attendance file, performs validations and matches students.
    Supports transaction isolation per file, row-level validation, configurable error thresholds,
    and duplicate handling.
    """
    import traceback
    
    # Initialize variables for the history/summary log
    rows_read = 0
    rows_inserted = 0
    rows_updated = 0
    rows_skipped = 0
    duplicate_rows = 0
    validation_errors = []
    
    # 1. Permanent historical file storage
    app_dir = os.path.dirname(os.path.abspath(__file__))
    upload_dir = os.path.join(app_dir, "..", "attendance_files")
    os.makedirs(upload_dir, exist_ok=True)
    timestamp_prefix = datetime.now().strftime("%Y%m%d%H%M%S_")
    unique_filename = timestamp_prefix + filename
    file_path = os.path.join(upload_dir, unique_filename)
    try:
        with open(file_path, "wb") as f:
            f.write(file_content)
    except Exception as e:
        err_msg = f"Failed to write file to permanent storage: {str(e)}"
        log_ingestion_error(db, filename, e)
        save_failed_history(db, filename, 0, err_msg, upload_user)
        return {
            "success": False,
            "filename": filename,
            "rows_read": 0,
            "rows_inserted": 0,
            "rows_updated": 0,
            "rows_skipped": 0,
            "duplicate_rows": 0,
            "validation_errors": [err_msg],
            "status": "Failed",
            "reason": err_msg
        }

    # Fetch active mapping version
    from .models import DynamicMapping
    active_mapping = db.query(DynamicMapping).filter(DynamicMapping.mapping_type == "attendance", DynamicMapping.is_active == True).first()
    mapping_dict = active_mapping.mapping_json if active_mapping else {}
    mapping_version_str = f"Version {active_mapping.version}" if active_mapping else "Default Heuristics"
    selected_sheet_name = active_mapping.sheet_name if (active_mapping and active_mapping.sheet_name) else None

    # 2. Parse file
    try:
        df = parse_spreadsheet_to_df(file_content, filename, sheet_name=selected_sheet_name)
        # Explicit Pandas Safety Check
        if df.empty:
            err_msg = "The uploaded spreadsheet contains no data or could not be parsed."
            save_failed_history(db, filename, 0, err_msg, upload_user, mapping_version=mapping_version_str)
            return {
                "success": False,
                "filename": filename,
                "rows_read": 0,
                "rows_inserted": 0,
                "rows_updated": 0,
                "rows_skipped": 0,
                "duplicate_rows": 0,
                "validation_errors": [err_msg],
                "status": "Failed",
                "reason": err_msg
            }
    except Exception as e:
        log_ingestion_error(db, filename, e)
        err_msg = f"Failed to open/parse attendance file: {str(e)}"
        save_failed_history(db, filename, 0, err_msg, upload_user, mapping_version=mapping_version_str)
        return {
            "success": False,
            "filename": filename,
            "rows_read": 0,
            "rows_inserted": 0,
            "rows_updated": 0,
            "rows_skipped": 0,
            "duplicate_rows": 0,
            "validation_errors": [err_msg],
            "status": "Failed",
            "reason": err_msg
        }

    rows_read = len(df)
    cols = normalize_pnpc_columns(df.columns)

    # Required column mapping
    perno_col_mapped = mapping_dict.get("per_no")
    date_col_mapped = mapping_dict.get("date")
    remarks_col_mapped = mapping_dict.get("status")
    name_col_mapped = mapping_dict.get("name")

    perno_col = perno_col_mapped if (perno_col_mapped and perno_col_mapped in df.columns) else next((cols[k] for k in cols if k in ["perno", "per.no", "personnelno", "personnelnumber", "personnel"] or "perno" in k or "persnl" in k), None)
    date_col = date_col_mapped if (date_col_mapped and date_col_mapped in df.columns) else next((cols[k] for k in cols if k in ["date", "calendardate", "attendancedate", "logdate"] or "date" in k), None)
    remarks_col = remarks_col_mapped if (remarks_col_mapped and remarks_col_mapped in df.columns) else next((cols[k] for k in cols if k in ["remarks", "remark", "status", "attendancestatus"] or "remark" in k), None)
    name_col = name_col_mapped if (name_col_mapped and name_col_mapped in df.columns) else next((cols[k] for k in cols if k in ["name", "employeename", "studentname", "fullname"] or "name" in k), None)

    if not perno_col or not date_col or not remarks_col:
        missing_cols = []
        if not perno_col: missing_cols.append("Per No")
        if not date_col: missing_cols.append("Date")
        if not remarks_col: missing_cols.append("Remarks (Attendance Status)")
        err_msg = f"Column mapping failed. Missing required columns: {', '.join(missing_cols)} (Mapping used: {mapping_version_str})"
        save_failed_history(db, filename, rows_read, err_msg, upload_user, mapping_version=mapping_version_str)
        return {
            "success": False,
            "filename": filename,
            "rows_read": rows_read,
            "rows_inserted": 0,
            "rows_updated": 0,
            "rows_skipped": 0,
            "duplicate_rows": 0,
            "validation_errors": [err_msg],
            "status": "Failed",
            "reason": err_msg
        }

    # Optional metadata columns
    psa_col_mapped = mapping_dict.get("psa")
    psa_text_col_mapped = mapping_dict.get("psa_text")
    shift_col_mapped = mapping_dict.get("shift")
    in_time_col_mapped = mapping_dict.get("in_time")
    out_time_col_mapped = mapping_dict.get("out_time")
    total_hours_col_mapped = mapping_dict.get("total_hours")
    emp_grade_col_mapped = mapping_dict.get("employee_grade")

    psa_col = psa_col_mapped if (psa_col_mapped and psa_col_mapped in df.columns) else next((cols[k] for k in cols if k in ["psa", "psacode"] or k == "psa"), None)
    psa_text_col = psa_text_col_mapped if (psa_text_col_mapped and psa_text_col_mapped in df.columns) else next((cols[k] for k in cols if "psatext" in k or k == "psatext"), None)
    eg_col = next((cols[k] for k in cols if k in ["eg", "employeegroup"] or k == "eg"), None)
    esg_text_col = next((cols[k] for k in cols if "esgtext" in k or "employeesubgroup" in k), None)
    emp_category_col = next((cols[k] for k in cols if "employeecategory" in k or "category" in k), None)
    emp_grade_col = emp_grade_col_mapped if (emp_grade_col_mapped and emp_grade_col_mapped in df.columns) else next((cols[k] for k in cols if "employeegrade" in k or "grade" in k), None)
    shift_col = shift_col_mapped if (shift_col_mapped and shift_col_mapped in df.columns) else next((cols[k] for k in cols if k in ["shift", "rostshift"] or "shift" in k), None)
    in_time_col = in_time_col_mapped if (in_time_col_mapped and in_time_col_mapped in df.columns) else next((cols[k] for k in cols if "intime" in k or "punchin" in k or k == "in"), None)
    out_time_col = out_time_col_mapped if (out_time_col_mapped and out_time_col_mapped in df.columns) else next((cols[k] for k in cols if "outtime" in k or "punchout" in k or k == "out"), None)
    total_hours_col = total_hours_col_mapped if (total_hours_col_mapped and total_hours_col_mapped in df.columns) else next((cols[k] for k in cols if "totalhours" in k or "hours" in k), None)

    # 3. Perform Row Validation & Collect Rows
    invalid_rows_count = 0
    valid_rows_to_process = []
    
    for idx, row in df.iterrows():
        raw_per_no = row.get(perno_col)
        raw_name = row.get(name_col) if name_col else None
        raw_date = row.get(date_col)
        raw_remarks = row.get(remarks_col)
        
        is_valid, err_reason = validate_row_fields(raw_per_no, raw_name, raw_date, raw_remarks)
        if not is_valid:
            invalid_rows_count += 1
            val_err_str = f"Row {idx + 1}: {err_reason} (Per No: {raw_per_no}, Name: {raw_name}, Date: {raw_date}, Remarks: {raw_remarks})"
            validation_errors.append(val_err_str)
        else:
            valid_rows_to_process.append(row)

    # 4. Check File Failure Threshold
    if rows_read > 0:
        invalid_rate = invalid_rows_count / rows_read
        if invalid_rate > threshold:
            err_msg = f"Invalid Data Threshold Exceeded. {invalid_rows_count} of {rows_read} rows were invalid ({invalid_rate:.1%}, threshold is {threshold:.1%})."
            save_failed_history(db, filename, rows_read, err_msg, upload_user)
            log_ingestion_error(db, filename, ValueError(err_msg))
            return {
                "success": False,
                "filename": filename,
                "rows_read": rows_read,
                "rows_inserted": 0,
                "rows_updated": 0,
                "rows_skipped": invalid_rows_count,
                "duplicate_rows": 0,
                "validation_errors": validation_errors,
                "status": "Failed",
                "reason": err_msg
            }

    # 5. Process Valid Rows inside a nested transaction (File Isolation)
    db.begin_nested()
    try:
        valid_pcu_rows = []
        for row in valid_rows_to_process:
            raw_per_no = str(row[perno_col]).strip()
            if raw_per_no.endswith(".0"):
                raw_per_no = raw_per_no[:-2]
            
            if int(raw_per_no) >= 11102150:
                student = db.query(Student).filter(Student.per_no == raw_per_no).first()
                if student:
                    valid_pcu_rows.append((row, student, raw_per_no))
                else:
                    rows_skipped += 1
            else:
                rows_skipped += 1

        # If override is True, delete existing DB records first
        if override and len(valid_pcu_rows) > 0:
            filters = []
            for row, student, clean_per_no in valid_pcu_rows:
                resolved_d = resolve_date_str(row[date_col])
                if resolved_d:
                    filters.append((StudentAttendanceLedger.per_no == clean_per_no) & (StudentAttendanceLedger.date == resolved_d))
            
            if len(filters) > 0:
                from sqlalchemy import or_
                chunk_size = 500
                for i in range(0, len(filters), chunk_size):
                    db.query(StudentAttendanceLedger).filter(
                        or_(*filters[i:i+chunk_size])
                    ).delete(synchronize_session=False)

        # Process each row
        processed_keys = {}
        
        for row, student, clean_per_no in valid_pcu_rows:
            date_str = resolve_date_str(row[date_col])
            raw_remarks = clean_cell_str(row.get(remarks_col))
            status = resolve_pa_status(raw_remarks)
            
            psa_val = clean_cell_str(row.get(psa_col)) if psa_col else None
            psa_text_val = clean_cell_str(row.get(psa_text_col)) if psa_text_col else None
            eg_val = clean_cell_str(row.get(eg_col)) if eg_col else None
            esg_text_val = clean_cell_str(row.get(esg_text_col)) if esg_text_col else None
            emp_cat_val = clean_cell_str(row.get(emp_category_col)) if emp_category_col else None
            emp_grade_val = clean_cell_str(row.get(emp_grade_col)) if emp_grade_col else None
            shift_val = clean_cell_str(row.get(shift_col)) if shift_col else None
            in_time_val = resolve_time_str(row.get(in_time_col)) if in_time_col else None
            out_time_val = resolve_time_str(row.get(out_time_col)) if out_time_col else None
            
            total_hours_val = None
            if total_hours_col:
                raw_hours = row.get(total_hours_col)
                if raw_hours is not None and not pd.isna(raw_hours):
                    try:
                        total_hours_val = float(raw_hours)
                    except ValueError:
                        pass
                        
            shop_floor = psa_text_val or psa_val or "PNPC"
            
            key = (clean_per_no, date_str)
            is_dup = False
            ledger_entry = None
            
            if key in processed_keys:
                is_dup = True
                duplicate_rows += 1
                if duplicate_mode == "update":
                    ledger_entry = processed_keys[key]
                else:
                    rows_skipped += 1
                    continue
            else:
                existing_db = db.query(StudentAttendanceLedger).filter(
                    StudentAttendanceLedger.per_no == clean_per_no,
                    StudentAttendanceLedger.date == date_str
                ).first()
                
                if existing_db:
                    is_dup = True
                    duplicate_rows += 1
                    if duplicate_mode == "update":
                        ledger_entry = existing_db
                        processed_keys[key] = ledger_entry
                    else:
                        rows_skipped += 1
                        continue
                else:
                    ledger_entry = StudentAttendanceLedger(
                        student_id=student.student_id,
                        per_no=clean_per_no,
                        ticket_no=student.ticket_no,
                        date=date_str
                    )
                    db.add(ledger_entry)
                    processed_keys[key] = ledger_entry
                    rows_inserted += 1
            
            if is_dup and duplicate_mode == "update":
                rows_updated += 1
                
            ledger_entry.status = status
            ledger_entry.shift = shift_val
            ledger_entry.in_time = in_time_val
            ledger_entry.out_time = out_time_val
            ledger_entry.timestamp_logged = datetime.now().isoformat()
            ledger_entry.shop_floor = shop_floor
            ledger_entry.psa = psa_val
            ledger_entry.psa_text = psa_text_val
            ledger_entry.cost_centre_text = psa_text_val
            ledger_entry.access_control_group = eg_val
            ledger_entry.work_status = esg_text_val
            ledger_entry.punch_type = emp_cat_val
            ledger_entry.employee_grade = emp_grade_val
            ledger_entry.remarks = emp_grade_val or raw_remarks
            ledger_entry.total_hours = total_hours_val

        rows_skipped += invalid_rows_count

        db.flush()

        # Recalculate payout eligibility
        for s in db.query(Student).all():
            finance = db.query(Finance).filter(Finance.student_id == s.student_id).first()
            if finance:
                present_count = db.query(StudentAttendanceLedger).filter(
                    StudentAttendanceLedger.student_id == s.student_id,
                    StudentAttendanceLedger.status == "Present"
                ).count()
                finance.attendance_payout_eligible = present_count >= 15

        # Create upload history entry
        upload_history = AttendanceUploadHistory(
            upload_timestamp=datetime.now().isoformat(),
            filename=filename,
            rows_processed=rows_read,
            rows_matched=rows_inserted + rows_updated,
            rows_inserted=rows_inserted,
            rows_updated=rows_updated,
            rows_skipped=rows_skipped,
            upload_status="Success",
            upload_user=upload_user,
            failure_reason="",
            mapping_version=mapping_version_str
        )
        db.add(upload_history)

        db.commit()

        return {
            "success": True,
            "filename": filename,
            "rows_read": rows_read,
            "rows_inserted": rows_inserted,
            "rows_updated": rows_updated,
            "rows_skipped": rows_skipped,
            "duplicate_rows": duplicate_rows,
            "validation_errors": validation_errors,
            "status": "Success",
            "reason": ""
        }
        
    except Exception as e:
        db.rollback()
        log_ingestion_error(db, filename, e)
        err_msg = f"Database transaction aborted: {str(e)}"
        save_failed_history(db, filename, rows_read, err_msg, upload_user)
        return {
            "success": False,
            "filename": filename,
            "rows_read": rows_read,
            "rows_inserted": 0,
            "rows_updated": 0,
            "rows_skipped": rows_read,
            "duplicate_rows": 0,
            "validation_errors": validation_errors + [err_msg],
            "status": "Failed",
            "reason": err_msg
        }

def validate_row_fields(raw_per_no, raw_name, raw_date, raw_remarks) -> tuple[bool, str]:
    if pd.isna(raw_per_no) or raw_per_no is None:
        return False, "Missing Per No"
    per_no_str = str(raw_per_no).strip()
    if per_no_str == "" or per_no_str.lower() == "nan":
        return False, "Missing Per No"
    if per_no_str.endswith(".0"):
        per_no_str = per_no_str[:-2]
    if not per_no_str.isdigit():
        return False, "Invalid Per No Format"

    if raw_name is not None and not pd.isna(raw_name):
        name_str = str(raw_name).strip()
        if name_str == "" or name_str.lower() == "nan":
            return False, "Missing Name"

    if pd.isna(raw_date) or raw_date is None:
        return False, "Missing Date"
    date_str = str(raw_date).strip()
    if date_str == "" or date_str.lower() == "nan":
        return False, "Missing Date"
    resolved_date = resolve_date_str(raw_date)
    if not resolved_date:
        return False, "Malformed Date"
    import re
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", resolved_date):
        return False, "Malformed Date"
    try:
        from datetime import date
        parts = [int(p) for p in resolved_date.split("-")]
        date(parts[0], parts[1], parts[2])
    except ValueError:
        return False, "Malformed Date"

    if pd.isna(raw_remarks) or raw_remarks is None:
        return False, "Missing Attendance Status"
    remarks_str = str(raw_remarks).strip()
    if remarks_str == "" or remarks_str.lower() == "nan":
        return False, "Missing Attendance Status"
    
    s = remarks_str.lower()
    if s not in ["present", "p", "1", "yes", "true", "x", "absent", "a", "0", "no", "false"]:
        return False, "Invalid Attendance Status"

    return True, ""

def log_ingestion_error(db: Session, filename: str, exception: Exception):
    import traceback
    try:
        db.begin_nested()
        err_log = IngestionErrorLog(
            filename=filename,
            exception_type=type(exception).__name__,
            exception_message=str(exception),
            full_traceback=traceback.format_exc(),
            timestamp=datetime.now().isoformat()
        )
        db.add(err_log)
        db.commit()
    except Exception as e:
        print(f"Failed to log ingestion error to database: {e}")

def save_failed_history(db: Session, filename: str, rows_read: int, reason: str, upload_user: str, mapping_version: str = None):
    try:
        db.begin_nested()
        hist = AttendanceUploadHistory(
            upload_timestamp=datetime.now().isoformat(),
            filename=filename,
            rows_processed=rows_read,
            rows_matched=0,
            rows_inserted=0,
            rows_updated=0,
            rows_skipped=rows_read,
            upload_status="Failed",
            upload_user=upload_user,
            failure_reason=reason,
            mapping_version=mapping_version
        )
        db.add(hist)
        db.commit()
    except Exception as e:
        print(f"Failed to save failed upload history to database: {e}")



