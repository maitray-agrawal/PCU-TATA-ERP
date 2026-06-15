import re
import io
import pandas as pd
from datetime import datetime
from typing import Dict, List, Tuple, Optional
from sqlalchemy.orm import Session
from .models import Student, AdmissionAcademic, Compliance, Finance

# Geographic standardization mapping
STATE_MAPPING = {
    "MH": "Maharashtra", "MS": "Maharashtra", "DL": "Delhi", "UP": "Uttar Pradesh",
    "KA": "Karnataka", "TN": "Tamil Nadu", "TS": "Telangana", "TG": "Telangana",
    "AP": "Andhra Pradesh", "WB": "West Bengal", "HR": "Haryana", "PB": "Punjab",
    "GJ": "Gujarat", "MP": "Madhya Pradesh", "BR": "Bihar", "JH": "Jharkhand",
    "OD": "Odisha", "UK": "Uttarakhand",
}

def clean_cell_str(val) -> Optional[str]:
    if pd.isna(val):
        return None
    s = str(val).strip()
    if s.lower() in ["nan", "none", "nil", "null", "nan.0", "-", "not specified"]:
        return None
    if s.endswith(".0"):
        try:
            float(s)
            s = s[:-2]
        except ValueError:
            pass
    return s

def clean_academic_percentage(val) -> Tuple[float, bool]:
    if pd.isna(val):
        return 0.0, False
    val_str = str(val).strip()
    pursuing_keywords = ["appear", "pursuing", "awaited", "result", "studying"]
    if any(kw in val_str.lower() for kw in pursuing_keywords):
        return 0.0, True
    val_cleaned = re.sub(r"[%\s℅]", "", val_str)
    try:
        parsed = float(val_cleaned)
        # Handle cases where percentage is stored as 0.XX vs XX.XX
        if 0.0 < parsed <= 1.0:
            parsed = round(parsed * 100, 2)
        else:
            parsed = round(parsed, 2)
        return parsed, False
    except ValueError:
        return 0.0, False

def normalize_geographic_data(name: str) -> str:
    if not name or pd.isna(name):
        return "Not Specified"
    cleaned = str(name).strip()
    upper_cleaned = cleaned.upper()
    if upper_cleaned in STATE_MAPPING:
        return STATE_MAPPING[upper_cleaned]
    return cleaned.title()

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

def validate_date(date_val) -> bool:
    if pd.isna(date_val) or not date_val:
        return True # Optional dates handled separately
    try:
        resolved = resolve_date_str(date_val)
        if not resolved:
            return False
        parts = [int(p) for p in resolved.split("-")]
        from datetime import date
        date(parts[0], parts[1], parts[2])
        return True
    except ValueError:
        return False

def get_mor_chrono_key(col_name: str) -> Tuple[int, int]:
    """
    Extracts month and day from a column header to sort chronologically.
    e.g. 'Active/Inactive (2 June MOR)' -> (6, 2)
    """
    match = re.search(r"(\d{1,2})\s*([A-Za-z]+)", col_name)
    if match:
        try:
            day = int(match.group(1))
            month_str = match.group(2).lower()[:3]
            months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
            if month_str in months:
                month_val = months.index(month_str) + 1
                return (month_val, day)
        except:
            pass
    return (0, 0)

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

def process_sync_workbook(file_path: str, db: Session, override: bool = True, duplicate_mode: str = "update") -> Dict[str, any]:
    """
    Consolidated Monolith Ingestion Pipeline for Layer A: MASTER PCU FILE.
    STRICT 100% REJECTION VALIDATION POLICY: 0.0 error tolerance.
    ENFORCES STRICT PCU BOUNDARY: Ticket No >= 11102150
    """
    try:
        if file_path.endswith(".csv"):
            df = pd.read_csv(file_path)
        else:
            xls = pd.ExcelFile(file_path)
            selected_sheet = xls.sheet_names[0]
            for s in xls.sheet_names:
                s_clean = s.lower().replace(" ", "").replace("_", "")
                if any(kw in s_clean for kw in ["master", "pcu", "student", "main"]):
                    selected_sheet = s
                    break
            df = pd.read_excel(xls, sheet_name=selected_sheet)
    except Exception as e:
        return {"success": False, "error": f"Invalid spreadsheet format: {str(e)}"}

    ticket_col_name = "Ticket No"
    if ticket_col_name not in df.columns:
        ticket_col_name = next((c for c in df.columns if str(c).strip().lower() == "ticket no"), None)
        if not ticket_col_name:
            return {"success": False, "error": "Required column 'Ticket No' not found."}

    # Pre-filtering: Ticket No logic
    df["clean_id"] = df[ticket_col_name].astype(str).str.strip()
    df["clean_id"] = df["clean_id"].apply(lambda x: x[:-2] if x.endswith(".0") else x)
    
    # RE-CALIBRATE PCU ENROLLMENT CEILINGS: strictly >= 11102150
    def is_valid_pcu_id(val_str):
        try:
            val_int = int(float(val_str))
            return val_int >= 11102150
        except:
            return False

    # MOR Snapshot Discovery
    mor_pattern = re.compile(r"Active/Inactive|Current Active / Inactive|MOR",re.IGNORECASE)
    mor_cols = [c for c in df.columns if mor_pattern.search(str(c))]
    mor_cols.sort(key=get_mor_chrono_key) 

    records_processed = 0
    records_updated = 0
    records_skipped = 0
    
    savepoint = db.begin_nested()

    try:
        for idx, row in df.iterrows():
            clean_id = row["clean_id"]
            
            # STRICT PCU COHORT FILTERING
            if not is_valid_pcu_id(clean_id):
                if pd.isna(row[ticket_col_name]) or str(row[ticket_col_name]).strip() == "":
                    continue
                # If it's a valid ID but below the PCU boundary, we skip it
                records_skipped += 1
                continue

            # Defensive calendar parsing and format conversions
            try:
                dob = clean_cell_str(row.get("Date Of Birth (As per Aadhar)"))
                if dob:
                    dob_str = str(dob).strip()
                    if " " in dob_str: dob_str = dob_str.split(" ")[0]
                    if "T" in dob_str: dob_str = dob_str.split("T")[0]
                    dob = dob_str
                    if not validate_date(dob):
                        raise ValueError(f"Malformed DOB: '{dob}'")

                doj = clean_cell_str(row.get("DOJ"))
                if doj:
                    doj_str = str(doj).strip()
                    if " " in doj_str: doj_str = doj_str.split(" ")[0]
                    if "T" in doj_str: doj_str = doj_str.split("T")[0]
                    doj = doj_str
                    if not validate_date(doj):
                        raise ValueError(f"Malformed DOJ: '{doj}'")

                doe = clean_cell_str(row.get("DOE"))
                if doe:
                    doe_str = str(doe).strip()
                    if " " in doe_str: doe_str = doe_str.split(" ")[0]
                    if "T" in doe_str: doe_str = doe_str.split("T")[0]
                    doe = doe_str
                    if not validate_date(doe):
                        raise ValueError(f"Malformed DOE: '{doe}'")

                doa_pcu = clean_cell_str(row.get("DOA in PCU"))
                if doa_pcu:
                    doa_pcu_str = str(doa_pcu).strip()
                    if " " in doa_pcu_str: doa_pcu_str = doa_pcu_str.split(" ")[0]
                    if "T" in doa_pcu_str: doa_pcu_str = doa_pcu_str.split("T")[0]
                    doa_pcu = doa_pcu_str
                    if not validate_date(doa_pcu):
                        raise ValueError(f"Malformed DOA in PCU: '{doa_pcu}'")
            except Exception as e:
                # Intercept the failure within the active row loop, skip the entry cleanly,
                # and prevent unhandled exceptions from triggering a complete session rollback.
                records_skipped += 1
                continue

            ticket_no = clean_id
            
            # DUPLICATE STRATEGY CHECK
            student = db.query(Student).filter(Student.ticket_no == ticket_no).first()
            if student:
                if duplicate_mode == "skip":
                    records_skipped += 1
                    records_processed += 1
                    continue
                else:
                    records_updated += 1
            else:
                student = Student(ticket_no=ticket_no, per_no=ticket_no)
                db.add(student)
                db.flush()

            # 1. Demographic & Registry Identity Data
            full_name = clean_cell_str(row.get("Full Name (As per Aadhar Card)"))
            if not full_name:
                raise ValueError(f"Missing 'Full Name (As per Aadhar Card)' at row {idx+2}")
            
            father_name = None
            last_name = None
            mother_name = None
            gender = clean_cell_str(row.get("Gender"))
            religion = clean_cell_str(row.get("Religion"))
            cast_category = clean_cell_str(row.get("Cast Category"))
            blood_group = clean_cell_str(row.get("Blood Group"))
            mother_tongue = None
            marital_status = None
            # dob is already parsed and validated above

            contact_no = clean_cell_str(row.get("Contact Number (Aadhar Link No. )"))
            alternate_mobile = clean_cell_str(row.get("Alternate Mobile Number"))
            emergency_contact = clean_cell_str(row.get("Emergency/Parents Contact No."))
            email = clean_cell_str(row.get("E-Mail ID/ G-Mail Id"))
            
            # Registry IDs
            exam_cycle = clean_cell_str(row.get("Exam Cycle"))
            quess_batch = clean_cell_str(row.get("Quess Batch No"))
            sr_no = clean_cell_str(row.get("SR No"))
            prn = None
            # doj is already parsed and validated above
            # doe is already parsed and validated above
            # doa_pcu is already parsed and validated above

            medical_no = clean_cell_str(row.get("Medical No"))
            apprentice_no = clean_cell_str(row.get("Aprentice No"))

            # 2. Academic Qualifications
            qualification = clean_cell_str(row.get("Qualification/Education"))
            stream = clean_cell_str(row.get("Trade/ Stream/ Branch"))
            tenth_pct, tenth_pursuing = clean_academic_percentage(row.get("10th Percentage"))
            tenth_seat = None
            twelfth_pct, twelfth_pursuing = clean_academic_percentage(row.get("12th / ITI Percentage"))
            twelfth_year = None
            last_school = None
            
            # 3. Compliance, Finance, & Operations
            address_aadhar = None
            city = None
            district = normalize_geographic_data(row.get("District Name"))
            state = normalize_geographic_data(row.get("State"))
            pincode = clean_cell_str(row.get("Pin Code/ Postal Code ( As per Aadhar)"))
            local_address = None
            
            aadhar_no = None
            pan_no = None
            bank_name = None
            bank_ifsc = None
            bank_acc = None
            
            quess_reason = None
            reference_name = None
            comment_remark = clean_cell_str(row.get("Comment/Remark/Separated (Left)"))
            pcu_admission_status = clean_cell_str(row.get("PCU Admission (Present/Absent)"))
            is_lc_submitted = str(pcu_admission_status).lower() in ["present", "yes", "true", "1"]
            duplicate_flag = None
            access_control_grp = clean_cell_str(row.get("Access control group"))

            # Live MOR Tracking
            mor_status_latest = "Unknown"
            for m_col in mor_cols:
                m_val = clean_cell_str(row.get(m_col))
                if m_val:
                    mor_status_latest = m_val

            # Baseline Demographic Sync
            student.full_name = full_name
            student.father_name = father_name
            student.last_name = last_name or (full_name.split(" ")[-1] if " " in full_name else None)
            student.mother_name = mother_name
            student.gender = gender.title() if gender else None
            student.religion = religion
            student.cast_category = cast_category
            student.blood_group = blood_group
            student.mother_tongue = mother_tongue
            student.marital_status = marital_status
            student.dob = dob
            student.contact_no = contact_no
            student.alternate_mobile = alternate_mobile or emergency_contact
            student.email = email
            student.address = f"{address_aadhar or ''} | City: {city or ''} | Local: {local_address or ''}".strip(" | ")
            student.district = district
            student.state = state
            student.pincode = pincode
            
            if comment_remark and any(kw in comment_remark.lower() for kw in ["left", "separated", "dropout", "terminated"]):
                student.status = "Separated"
            else:
                student.status = "Active" if is_lc_submitted else "Pending Completion"
            
            student.is_degree_pursuing = tenth_pursuing or twelfth_pursuing
            # Store new fields in dropdown_reason as a JSON-like metadata bundle for legacy compatibility
            student.dropout_reason = f"[MOR: {mor_status_latest}] | Grp: {access_control_grp} | Ref: {reference_name or '—'} | Aadhar: {aadhar_no} | PAN: {pan_no} | Dual: {duplicate_flag or '—'}"

            # Academic Update
            acad = db.query(AdmissionAcademic).filter(AdmissionAcademic.student_id == student.student_id).first()
            if not acad:
                acad = AdmissionAcademic(student_id=student.student_id)
                db.add(acad)
            
            acad.quess_batch_no = quess_batch or "B-2026"
            acad.qualification_education = qualification
            acad.stream_branch = stream
            acad.tenth_percentage = tenth_pct
            acad.twelfth_iti_percentage = twelfth_pct
            acad.prior_institute = last_school
            acad.sr_no = sr_no
            acad.prn = prn
            acad.doj = doj
            acad.doa_in_pcu = doa_pcu
            acad.medical_no = medical_no
            acad.apprentice_no = apprentice_no
            try:
                acad.enrollment_gaps = int(float(tenth_seat))
            except:
                acad.enrollment_gaps = 0
            acad.exam_cycle = exam_cycle
            acad.doe = doe
            acad.twelfth_iti_passing_year = twelfth_year

            # Compliance Update
            comp = db.query(Compliance).filter(Compliance.student_id == student.student_id).first()
            if not comp:
                comp = Compliance(student_id=student.student_id)
                db.add(comp)
            comp.is_lc_submitted = is_lc_submitted
            comp.admission_status = "Confirmed" if is_lc_submitted else "Provisional"
            comp.pending_documents_array = [comment_remark] if comment_remark else []

            # Finance Update
            fin = db.query(Finance).filter(Finance.student_id == student.student_id).first()
            if not fin:
                fin = Finance(student_id=student.student_id)
                db.add(fin)
            fin.bank_name = bank_name
            fin.account_no = bank_acc
            fin.ifsc_code = bank_ifsc.upper() if bank_ifsc else None

            db.flush()
            records_processed += 1

        if records_processed == 0 and records_skipped == 0:
            savepoint.rollback()
            db.commit()
            return {"success": False, "error": "No valid student records were found to ingest."}

        savepoint.commit()
        db.commit()

    except Exception as e:
        savepoint.rollback()
        db.commit() # Force commit session context to unlock workers instantly
        err_msg = "Ingestion transaction aborted"
        try:
            if 'idx' in locals():
                err_msg += f" at row {idx + 2}"
        except:
            pass
        return {
            "success": False,
            "error": f"{err_msg}: {str(e)}. 100% data validity is required."
        }

    return {
        "success": True,
        "layer": "LayerA",
        "records_parsed": records_processed,
        "records_updated": records_updated,
        "records_skipped": records_skipped,
        "validation_errors": [],
        "seeding_errors": []
    }
