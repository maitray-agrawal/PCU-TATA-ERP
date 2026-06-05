import pandas as pd
import numpy as np
import os
import re
from datetime import datetime
from app.database import engine, SessionLocal, Base
from app.models import Student, AdmissionAcademic, Compliance, Finance, StudentAttendanceLedger

# Map of months to normalize date-like sheet names
MONTH_MAP = {
    "jan": "01", "feb": "02", "mar": "03", "apr": "04", "may": "05", "jun": "06",
    "jul": "07", "aug": "08", "sep": "09", "oct": "10", "nov": "11", "dec": "12"
}

def clean_val(v):
    if pd.isna(v):
        return None
    s = str(v).strip()
    if s.lower() in ["nan", "none", "nil", "null", "", "nan.0", "-"]:
        return None
    return s

def clean_date_str(raw_date) -> str:
    if raw_date is None or (isinstance(raw_date, float) and pd.isna(raw_date)):
        return None
    
    # Handle timestamp format or numeric Excel date
    if isinstance(raw_date, (int, float)):
        try:
            from datetime import timedelta
            base = datetime(1899, 12, 30)
            return (base + timedelta(days=int(raw_date))).strftime("%Y-%m-%d")
        except:
            return str(raw_date)
            
    date_str = str(raw_date).strip()
    if " " in date_str:
        date_str = date_str.split(" ")[0]
    if "T" in date_str:
        date_str = date_str.split("T")[0]
        
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            dt = datetime.strptime(date_str, fmt)
            return dt.strftime("%Y-%m-%d")
        except ValueError:
            continue
    return date_str

def clean_time_str(raw_time) -> str:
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
        except:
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
    except:
        pass
    return time_str

def parse_sheet_date(sheet_name: str) -> str:
    # Try formats like 16_04_2026 or 01_05_2026 or 25_Feb_2026
    s = sheet_name.lower().strip()
    # Replace separators with spaces
    s = s.replace("_", " ").replace("-", " ")
    
    # Try finding patterns like "25 feb 2026" or "25 feb 26"
    m = re.search(r"(\d+)\s+([a-z]+)\s+(\d+)", s)
    if m:
        day = int(m.group(1))
        mon_str = m.group(2)[:3]
        year_str = m.group(3)
        if len(year_str) == 2:
            year = 2000 + int(year_str)
        else:
            year = int(year_str)
            
        month = MONTH_MAP.get(mon_str)
        if month:
            return f"{year}-{month}-{day:02d}"
            
    # Try finding patterns like "16 04 2026"
    m2 = re.search(r"(\d+)\s+(\d+)\s+(\d+)", s)
    if m2:
        day = int(m2.group(1))
        month = int(m2.group(2))
        year = int(m2.group(3))
        if year < 100:
            year += 2000
        return f"{year}-{month:02d}-{day:02d}"
        
    return None

def seed():
    db = SessionLocal()
    print("1. Wiping database tables clean...")
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    
    backend_dir = "/home/ubuntu/Documents/Pcu erp tata/backend"
    ojt_path = os.path.join(backend_dir, "live_ojt_sheet.xlsx")
    pnpc_path = os.path.join(backend_dir, "live_pnpc_sheet.xlsb")
    
    # Extract profiles
    print("2. Reading live_ojt_sheet.xlsx to extract unique student profiles...")
    xls = pd.ExcelFile(ojt_path)
    
    profiles = {}
    
    for sheet in xls.sheet_names:
        df = pd.read_excel(xls, sheet_name=sheet)
        cols = {col: str(col).lower().replace(" ", "").replace("_", "").replace(".", "").replace("/", "").replace("(", "").replace(")", "") for col in df.columns}
        
        perno_col = next((c for c, clean in cols.items() if "perno" in clean or "personnel" in clean), None)
        ticket_col = next((c for c, clean in cols.items() if "ticket" in clean), None)
        id_col = perno_col or ticket_col
        
        if not id_col:
            continue
            
        for _, row in df.iterrows():
            raw_id = clean_val(row[id_col])
            if not raw_id:
                continue
            if raw_id.endswith(".0"):
                raw_id = raw_id[:-2]
            
            try:
                val_int = int(float(raw_id))
                if val_int < 11102150:
                    continue
            except ValueError:
                continue
                
            if raw_id not in profiles:
                profiles[raw_id] = {}
                
            p = profiles[raw_id]
            
            def update_field(row_field_name, target_key):
                col_match = next((c for c, clean in cols.items() if row_field_name in clean), None)
                if col_match:
                    val = clean_val(row[col_match])
                    if val:
                        p[target_key] = val

            update_field("fullname", "full_name")
            update_field("name", "full_name")
            update_field("fathername", "father_name")
            update_field("mothername", "mother_name")
            update_field("lastname", "last_name")
            update_field("gender", "gender")
            update_field("religion", "religion")
            update_field("castcategory", "cast_category")
            update_field("bloodgroup", "blood_group")
            update_field("mothertongue", "mother_tongue")
            update_field("maritalstatus", "marital_status")
            update_field("dob", "dob")
            update_field("contactnumber", "contact_no")
            update_field("contact", "contact_no")
            update_field("alternatemobile", "alternate_mobile")
            update_field("email", "email")
            update_field("address", "address")
            update_field("district", "district")
            update_field("state", "state")
            update_field("pincode", "pincode")
            update_field("region", "region_classification")
            
            # Finance
            update_field("bankname", "bank_name")
            update_field("bankaccount", "bank_account_no")
            update_field("bankifsc", "bank_ifsc_code")
            
            # Academics
            update_field("quessbatchno", "quess_batch_no")
            update_field("srno", "sr_no")
            update_field("prn", "prn")
            update_field("doj", "doj")
            update_field("doainpcu", "doa_in_pcu")
            update_field("medicalno", "medical_no")
            update_field("apprenticeno", "apprentice_no")
            
            # Academics extras
            update_field("qualification", "qualification_education")
            update_field("trade", "stream_branch")
            update_field("10thpercentage", "tenth_percentage")
            update_field("12thitipercentage", "twelfth_iti_percentage")
            update_field("priorinstitute", "prior_institute")
            update_field("enrollmentgaps", "enrollment_gaps")

    print(f"   -> Found {len(profiles)} unique student profiles matching PCU criteria.")
    
    # Save student profiles to DB
    print("3. Saving student profiles to database...")
    student_map = {} # maps raw_id to database student_id
    
    for raw_id, p in profiles.items():
        # Clean gender
        gender = p.get("gender", "Not Specified")
        if gender:
            gender = gender.strip().title()
            
        student = Student(
            ticket_no=raw_id,
            per_no=raw_id,
            full_name=p.get("full_name", "Unknown Student"),
            father_name=p.get("father_name"),
            last_name=p.get("last_name"),
            mother_name=p.get("mother_name"),
            gender=gender,
            religion=p.get("religion"),
            cast_category=p.get("cast_category"),
            blood_group=p.get("blood_group"),
            mother_tongue=p.get("mother_tongue"),
            marital_status=p.get("marital_status"),
            dob=clean_date_str(p.get("dob")),
            contact_no=p.get("contact_no"),
            alternate_mobile=p.get("alternate_mobile"),
            email=p.get("email"),
            address=p.get("address"),
            district=p.get("district"),
            state=p.get("state"),
            pincode=p.get("pincode"),
            region_classification=p.get("region_classification", "Urban"),
            status="Active"
        )
        db.add(student)
        db.flush() # Populate student_id
        
        student_map[raw_id] = student.student_id
        
        # Academics
        tenth_pct = 0.0
        try:
            val = p.get("tenth_percentage")
            if val:
                tenth_pct = float(str(val).replace("%", "").strip())
        except:
            pass
            
        twelfth_pct = 0.0
        try:
            val = p.get("twelfth_iti_percentage")
            if val:
                twelfth_pct = float(str(val).replace("%", "").strip())
        except:
            pass
            
        academics = AdmissionAcademic(
            student_id=student.student_id,
            quess_batch_no=p.get("quess_batch_no", "Unknown"),
            qualification_education=p.get("qualification_education", "12th"),
            date_of_joining=clean_date_str(p.get("doj")),
            date_of_admission=clean_date_str(p.get("doa_in_pcu")),
            stream_branch=p.get("stream_branch", "General"),
            tenth_percentage=tenth_pct,
            twelfth_iti_percentage=twelfth_pct,
            prior_institute=p.get("prior_institute"),
            enrollment_gaps=0,
            sr_no=p.get("sr_no"),
            prn=p.get("prn"),
            doj=clean_date_str(p.get("doj")),
            doa_in_pcu=clean_date_str(p.get("doa_in_pcu")),
            medical_no=p.get("medical_no"),
            apprentice_no=p.get("apprentice_no")
        )
        db.add(academics)
        
        # Compliance
        compliance = Compliance(
            student_id=student.student_id,
            is_lc_submitted=True,
            pending_documents_array=[],
            admission_status="Confirmed"
        )
        db.add(compliance)
        
        # Finance
        finance = Finance(
            student_id=student.student_id,
            bank_name=p.get("bank_name"),
            account_no=p.get("bank_account_no"),
            ifsc_code=p.get("bank_ifsc_code"),
            attendance_payout_eligible=False
        )
        db.add(finance)
        
    db.commit()
    print("   -> Student profiles saved successfully.")
    
    # Load Attendance Records
    print("4. Seeding attendance logs from live_ojt_sheet.xlsx daily sheets...")
    attendance_count = 0
    seen_attendance = set() # (student_id, date) to prevent duplicates
    
    for sheet in xls.sheet_names:
        date_str = parse_sheet_date(sheet)
        if not date_str:
            continue
            
        df = pd.read_excel(xls, sheet_name=sheet)
        cols = {col: str(col).lower().replace(" ", "").replace("_", "").replace(".", "").replace("/", "").replace("(", "").replace(")", "") for col in df.columns}
        
        perno_col = next((c for c, clean in cols.items() if "perno" in clean or "personnel" in clean), None)
        ticket_col = next((c for c, clean in cols.items() if "ticket" in clean), None)
        id_col = perno_col or ticket_col
        
        status_col = next((c for c, clean in cols.items() if "status" in clean), None)
        shift_col = next((c for c, clean in cols.items() if "shift" in clean), None)
        in_col = next((c for c, clean in cols.items() if "intime" in clean or "punchin" in clean), None)
        out_col = next((c for c, clean in cols.items() if "outtime" in clean or "punchout" in clean), None)
        
        # Extra columns
        psa_col = next((c for c, clean in cols.items() if "psatext" in clean or "psa" in clean), None)
        cost_col = next((c for c, clean in cols.items() if "costcentretext" in clean or "costcentre" in clean), None)
        wcc_col = next((c for c, clean in cols.items() if "workingcostcentre" in clean), None)
        acg_col = next((c for c, clean in cols.items() if "accesscontrolgroup" in clean), None)
        hours_col = next((c for c, clean in cols.items() if "totalhours" in clean), None)
        rem_col = next((c for c, clean in cols.items() if "remarks" in clean), None)
        
        if not id_col:
            continue
            
        for _, row in df.iterrows():
            raw_id = clean_val(row[id_col])
            if not raw_id:
                continue
            if raw_id.endswith(".0"):
                raw_id = raw_id[:-2]
                
            student_id = student_map.get(raw_id)
            if not student_id:
                continue
                
            unique_key = (student_id, date_str)
            if unique_key in seen_attendance:
                continue
                
            # Parse status
            raw_status = clean_val(row.get(status_col)) if status_col else "Present"
            status = "Present"
            if raw_status and "abs" in raw_status.lower():
                status = "Absent"
                
            total_hours = None
            if hours_col:
                try:
                    total_hours = float(row[hours_col])
                except:
                    pass
                    
            ledger = StudentAttendanceLedger(
                student_id=student_id,
                ticket_no=raw_id,
                per_no=raw_id,
                date=date_str,
                status=status,
                shift=clean_val(row.get(shift_col)) if shift_col else "A",
                in_time=clean_time_str(row.get(in_col)) if in_col else None,
                out_time=clean_time_str(row.get(out_col)) if out_col else None,
                timestamp_logged=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                psa_text=clean_val(row.get(psa_col)) if psa_col else None,
                cost_centre=clean_val(row.get(cost_col)) if cost_col else None,
                working_cost_centre=clean_val(row.get(wcc_col)) if wcc_col else None,
                access_control_group=clean_val(row.get(acg_col)) if acg_col else None,
                total_hours=total_hours,
                remarks=clean_val(row.get(rem_col)) if rem_col else None
            )
            db.add(ledger)
            seen_attendance.add(unique_key)
            attendance_count += 1
            
    print(f"   -> Seeded {attendance_count} attendance log entries from ojt sheet.")
    
    # Load from live_pnpc_sheet.xlsb
    print("5. Seeding attendance logs from live_pnpc_sheet.xlsb...")
    pnpc_df = pd.read_excel(pnpc_path, engine="pyxlsb")
    pnpc_cols = {col: str(col).lower().replace(" ", "").replace("_", "").replace(".", "").replace("/", "").replace("(", "").replace(")", "") for col in pnpc_df.columns}
    
    id_col = next((c for c, clean in pnpc_cols.items() if "perno" in clean or "personnel" in clean or "ticket" in clean), None)
    date_col = next((c for c, clean in pnpc_cols.items() if "date" in clean), None)
    status_col = next((c for c, clean in pnpc_cols.items() if "presentabsent" in clean or "status" in clean), None)
    shift_col = next((c for c, clean in pnpc_cols.items() if "shift" in clean), None)
    in_col = next((c for c, clean in pnpc_cols.items() if "intime" in clean), None)
    out_col = next((c for c, clean in pnpc_cols.items() if "outtime" in clean), None)
    psa_col = next((c for c, clean in pnpc_cols.items() if "psatext" in clean), None)
    wcc_col = next((c for c, clean in pnpc_cols.items() if "workingcostcentre" in clean), None)
    acg_col = next((c for c, clean in pnpc_cols.items() if "accesscontrolgroup" in clean), None)
    
    pnpc_count = 0
    for _, row in pnpc_df.iterrows():
        raw_id = clean_val(row[id_col])
        if not raw_id:
            continue
        if raw_id.endswith(".0"):
            raw_id = raw_id[:-2]
            
        student_id = student_map.get(raw_id)
        if not student_id:
            continue
            
        raw_date = row.get(date_col)
        date_str = clean_date_str(raw_date)
        if not date_str:
            continue
            
        unique_key = (student_id, date_str)
        if unique_key in seen_attendance:
            continue
            
        raw_status = clean_val(row.get(status_col)) if status_col else "Present"
        status = "Present"
        if raw_status and "abs" in raw_status.lower():
            status = "Absent"
            
        ledger = StudentAttendanceLedger(
            student_id=student_id,
            ticket_no=raw_id,
            per_no=raw_id,
            date=date_str,
            status=status,
            shift=clean_val(row.get(shift_col)) if shift_col else "A",
            in_time=clean_time_str(row.get(in_col)) if in_col else None,
            out_time=clean_time_str(row.get(out_col)) if out_col else None,
            timestamp_logged=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            psa_text=clean_val(row.get(psa_col)) if psa_col else None,
            working_cost_centre=clean_val(row.get(wcc_col)) if wcc_col else None,
            access_control_group=clean_val(row.get(acg_col)) if acg_col else None
        )
        db.add(ledger)
        seen_attendance.add(unique_key)
        pnpc_count += 1
        
    db.commit()
    print(f"   -> Seeded {pnpc_count} attendance log entries from pnpc sheet.")
    
    # Calculate payout eligibility
    print("6. Calculating stipend payout eligibility (Present count >= 15)...")
    payout_count = 0
    finances = db.query(Finance).all()
    for f in finances:
        presents = db.query(StudentAttendanceLedger).filter(
            StudentAttendanceLedger.student_id == f.student_id,
            StudentAttendanceLedger.status == "Present"
        ).count()
        if presents >= 15:
            f.attendance_payout_eligible = True
            payout_count += 1
            
    db.commit()
    print(f"   -> Updated stipend eligibility: {payout_count} students eligible.")
    
    db.close()
    print("Seeding completed successfully!")

if __name__ == "__main__":
    seed()
