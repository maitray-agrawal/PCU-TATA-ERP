import io
import pandas as pd

def create_sample_layer_a_xlsx() -> io.BytesIO:
    """
    Creates an in-memory sample representing Source Layer A (Induction Data).
    Contains raw demographics, batch, academics, and qualification indicators.
    """
    layer_a_data = {
        "Per No": ["11102150", "11102151", "11102152", "11102153", "11102154", "11102155"],
        "Ticket No": ["T-1001", "T-1002", "T-1003", "T-1004", "T-1005", "T-1006"],
        "Student Name": ["Aarav Sharma", "Priya Patel", "Vikram Singh", "Anjali Deshmukh", "Rahul Verma", "Sneha Reddy"],
        "Gender": ["Male", "Female", "Male", "Female", "Male", "Female"],
        "DOB": ["2002-05-14", "2003-08-22", "2001-12-05", "2003-03-19", "2002-10-30", "2004-01-15"],
        "Contact No": ["9876543210", "8765432109", "7654321098", "9812345678", "8823456789", "7734567890"],
        "Alternate Mobile": ["9876543211", "8765432110", "", "9812345679", "", ""],
        "Email": [
            "aarav@example.com", "priya@example.com", "vikram@example.com", 
            "anjali@example.com", "rahul@example.com", "sneha@example.com"
        ],
        "Address": ["Flat 101, Shanti Niketan", "Row House 4, Green Glen", "12/A, Metro Residency", "Plot 45, Hill View", "Sector 15, Vashi", "B-402, Royal Palms"],
        "District Name": ["   pune ", "Mumbai", "New Delhi", " Nagpur ", "Bangalore", "Hyderabad"],
        "State": ["MH", "MH", "DL", "MH", "KA", "TS"],
        "Pincode": ["411001", "400001", "110001", "440001", "560001", "500001"],
        "Region Classification": ["Urban", "Urban", "Metro", "Semi-Urban", "Urban", "Urban"],
        "Quess Batch No": ["B-2026-A", "B-2026-A", "B-2026-B", "B-2026-B", "B-2026-A", "B-2026-C"],
        "Date of Joining": ["2026-01-10", "2026-01-10", "2026-01-15", "2026-01-15", "2026-01-10", "2026-02-01"],
        "Date of Admission": ["2026-01-12", "2026-01-12", "2026-01-18", "2026-01-17", "2026-01-11", "2026-02-04"],
        "Stream/Trade": ["Machinist", "Electrical", "Electronics", "Machinist", "Fitter", "Computer ITI"],
        "10th Percentage": ["84.50%", "78.20%", "89.10 ℅", "65.40%", "Appear", "92.00%"],
        "12th/ITI Percentage": ["79.30%", "Appear", "82.40%", "58.00%", "72.10%", "85.60%"],
        "Prior Institute": [
            "Pune Technical High", "St. Marys Mumbai", "Delhi Science Academy", 
            "Nagpur City School", "Bangalore Boys School", "Hyderabad Girls Poly"
        ],
        "Enrollment Gaps": [0, 0, 1, 2, 0, 0],
        "Qualification Education": ["12th", "12th", "12th", "12th", "ITI", "ITI"]
    }
    
    df = pd.DataFrame(layer_a_data)
    output = io.BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        df.to_excel(writer, sheet_name="Induction Data", index=False)
    output.seek(0)
    return output

def create_sample_layer_b_xlsx() -> io.BytesIO:
    """
    Creates an in-memory sample representing Source Layer B (Document Pending List).
    Contains document checklists, bank metadata, and attrition markers.
    """
    layer_b_data = {
        "Per No": ["11102150", "11102151", "11102152", "11102153", "11102154", "11102155"],
        "Ticket No": ["T-1001", "T-1002", "T-1003", "T-1004", "T-1005", "T-1006"],
        "LC Submitted": ["Yes", "No", "Yes", "No", "Yes", "Yes"],
        "Pending Documents": ["None", "Leaving Certificate, Aadhaar Copy", "None", "Leaving Certificate, Photo", "Marksheet copy", "None"],
        "Admission Status": ["Confirmed", "Provisional", "Confirmed", "Pending", "Confirmed", "Confirmed"],
        "Bank Name": ["HDFC Bank", "State Bank of India", "ICICI Bank", "HDFC Bank", "Axis Bank", "State Bank of India"],
        "Account No": ["50100234129845", "11029384756", "002938471029", "50100345129876", "912010048291023", "33019283746"],
        "IFSC Code": ["HDFC0000104", "SBIN0001234", "ICIC0000029", "HDFC0000104", "UTIB0000056", "SBIN0004567"],
        "Status": ["Active", "Active", "Active", "Inactive", "Active", "Active"],
        "Reason": ["None", "None", "None", "Family Relocation", "None", "None"]
    }
    
    df = pd.DataFrame(layer_b_data)
    output = io.BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        df.to_excel(writer, sheet_name="Document Pending List", index=False)
    output.seek(0)
    return output

def create_sample_layer_c_xlsx() -> io.BytesIO:
    """
    Creates an in-memory sample representing Source Layer C (PNPC Form Responses).
    Tracks row-by-row daily attendance ledger entries with Shift, In, and Out times.
    """
    per_nos = []
    dates = []
    statuses = []
    shifts = []
    in_times = []
    out_times = []
    floors = []
    psa_texts = []
    egs = []
    esg_texts = []
    emp_categories = []
    emp_grades = []
    
    # Generate 17 records for 11102150 (16 Present, 1 Absent, Payout Eligible)
    for i in range(1, 18):
        day_str = f"2026-05-{i:02d}"
        per_nos.append("11102150")
        dates.append(day_str)
        if i < 17:
            statuses.append("Present")
            in_times.append("08:30")
            out_times.append("17:30")
        else:
            statuses.append("Absent")
            in_times.append("")
            out_times.append("")
        shifts.append("Day Shift")
        floors.append("Shop Floor CNC-01")
        psa_texts.append("PSA CNC-01")
        egs.append("Apprentice")
        esg_texts.append("Vocational")
        emp_categories.append("Contract")
        emp_grades.append("Grade A")
        
    # Generate 5 records for 11102151 (All Present, Ineligible)
    for i in range(1, 6):
        day_str = f"2026-05-{i:02d}"
        per_nos.append("11102151")
        dates.append(day_str)
        statuses.append("Present")
        shifts.append("General Shift")
        in_times.append("09:00")
        out_times.append("18:00")
        floors.append("Shop Floor Assembly")
        psa_texts.append("PSA Assembly")
        egs.append("Apprentice")
        esg_texts.append("Vocational")
        emp_categories.append("Contract")
        emp_grades.append("Grade B")
        
    # Generate 10 records for 11102152 (All Present, Ineligible)
    for i in range(1, 11):
        day_str = f"2026-05-{i:02d}"
        per_nos.append("11102152")
        dates.append(day_str)
        statuses.append("Present")
        shifts.append("Night Shift")
        in_times.append("20:00")
        out_times.append("05:00")
        floors.append("Shop Floor Foundry")
        psa_texts.append("PSA Foundry")
        egs.append("Apprentice")
        esg_texts.append("Vocational")
        emp_categories.append("Contract")
        emp_grades.append("Grade C")

    df = pd.DataFrame({
        "Per No": per_nos,
        "Date": dates,
        "Remarks": statuses,
        "Shift": shifts,
        "In Time": in_times,
        "Out Time": out_times,
        "PSA Text": psa_texts,
        "PSA": floors,
        "EG": egs,
        "ESG Text": esg_texts,
        "Employee Category": emp_categories,
        "Employee Grade": emp_grades
    })
    
    output = io.BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        df.to_excel(writer, sheet_name="PNPC Daily Attendance", index=False)
    output.seek(0)
    return output
