import io
import pandas as pd

def create_sample_layer_a_xlsx() -> io.BytesIO:
    """
    Creates an in-memory sample representing Source Layer A (Induction Data).
    Contains raw demographics, batch, academics, and qualification indicators.
    """
    layer_a_data = {
        "Per No": ["11102150", "11102151", "11102152", "11102153", "11102154", "11102155"],
        "Ticket No": ["11102150", "11102151", "11102152", "11102153", "11102154", "11102155"],
        "Full Name (As per Aadhar Card)": ["Aarav Sharma", "Priya Patel", "Vikram Singh", "Anjali Deshmukh", "Rahul Verma", "Sneha Reddy"],
        "Father Name": ["Ramesh Sharma", "Suresh Patel", "Mahendra Singh", "Ganesh Deshmukh", "Vijay Verma", "Krishna Reddy"],
        "Last Name ( Sir name )": ["Sharma", "Patel", "Singh", "Deshmukh", "Verma", "Reddy"],
        "Mother Name": ["Sunita Sharma", "Kokila Patel", "Savitri Singh", "Nalini Deshmukh", "Kiran Verma", "Laxmi Reddy"],
        "Gender": ["Male", "Female", "Male", "Female", "Male", "Female"],
        "Religion": ["Hindu", "Hindu", "Sikh", "Hindu", "Hindu", "Hindu"],
        "Cast Category": ["General", "OBC", "General", "OBC", "SC", "General"],
        "Blood Group": ["O+", "A+", "B+", "AB+", "O-", "A-"],
        "Monther Tounge": ["Hindi", "Gujarati", "Punjabi", "Marathi", "Hindi", "Telugu"],
        "Marital Status": ["Single", "Single", "Single", "Single", "Single", "Single"],
        "Date Of Birth (As per Aadhar)": ["2002-05-14", "2003-08-22", "2001-12-05", "2003-03-19", "2002-10-30", "2004-01-15"],
        "Contact Number (Aadhar Link No. )": ["9876543210", "8765432109", "7654321098", "9812345678", "8823456789", "7734567890"],
        "Alternate Mobile Number": ["9876543211", "8765432110", "", "9812345679", "", ""],
        "Emergency/Parents Contact No.": ["9876543211", "8765432110", "", "9812345679", "", ""],
        "E-Mail ID/ G-Mail Id": [
            "aarav@example.com", "priya@example.com", "vikram@example.com", 
            "anjali@example.com", "rahul@example.com", "sneha@example.com"
        ],
        "Full Adress (As per Aadhar)": ["Flat 101, Shanti Niketan", "Row House 4, Green Glen", "12/A, Metro Residency", "Plot 45, Hill View", "Sector 15, Vashi", "B-402, Royal Palms"],
        "City/ Village Name": ["Pune", "Mumbai", "New Delhi", "Nagpur", "Bangalore", "Hyderabad"],
        "District Name": ["   pune ", "Mumbai", "New Delhi", " Nagpur ", "Bangalore", "Hyderabad"],
        "State": ["MH", "MH", "DL", "MH", "KA", "TS"],
        "Pin Code/ Postal Code ( As per Aadhar)": ["411001", "400001", "110001", "440001", "560001", "500001"],
        "Current Address/ Local Address": ["Flat 101, Shanti Niketan", "Row House 4, Green Glen", "12/A, Metro Residency", "Plot 45, Hill View", "Sector 15, Vashi", "B-402, Royal Palms"],
        "Region Classification": ["Urban", "Urban", "Metro", "Semi-Urban", "Urban", "Urban"],
        "Quess Batch No": ["B-2026-A", "B-2026-A", "B-2026-B", "B-2026-B", "B-2026-A", "B-2026-C"],
        "DOJ": ["2026-01-10", "2026-01-10", "2026-01-15", "2026-01-15", "2026-01-10", "2026-02-01"],
        "DOA in PCU": ["2026-01-12", "2026-01-12", "2026-01-18", "2026-01-17", "2026-01-11", "2026-02-04"],
        "Trade/ Stream/ Branch": ["Machinist", "Electrical", "Electronics", "Machinist", "Fitter", "Computer ITI"],
        "10th Percentage": ["84.50%", "78.20%", "89.10 ℅", "65.40%", "Appear", "92.00%"],
        "10th Seat No./ Roll No.": ["S101", "S102", "S103", "S104", "S105", "S106"],
        "12th / ITI Percentage": ["79.30%", "Appear", "82.40%", "58.00%", "72.10%", "85.60%"],
        "12th / ITI Passing Year": ["2022", "2023", "2021", "2023", "2022", "2024"],
        "Last School/College/Institute/ITI Name": [
            "Pune Technical High", "St. Marys Mumbai", "Delhi Science Academy", 
            "Nagpur City School", "Bangalore Boys School", "Hyderabad Girls Poly"
        ],
        "Aadhar Card Number": ["123456789012", "234567890123", "345678901234", "456789012345", "567890123456", "678901234567"],
        "Pan Card Number": ["ABCDE1234F", "BCDEF2345G", "CDEFG3456H", "DEFGH4567I", "EFGHI5678J", "FGHIJ6789K"],
        "Bank Name": ["HDFC Bank", "SBI", "ICICI Bank", "HDFC Bank", "Axis Bank", "SBI"],
        "Bank Account No.": ["50100234129845", "11029384756", "002938471029", "50100345129876", "912010048291023", "33019283746"],
        "Bank Ifsc Code": ["HDFC0000104", "SBIN0001234", "ICIC0000029", "HDFC0000104", "UTIB0000056", "SBIN0004567"],
        "QuessReason": ["", "", "", "", "", ""],
        "Reference Name": ["", "", "", "", "", ""],
        "Comment/Remark/Separated (Left)": ["", "", "", "", "", ""],
        "PCU Admission (Present/Absent)": ["Present", "Present", "Present", "Present", "Present", "Present"],
        "Access control group": ["ACG1", "ACG1", "ACG2", "ACG2", "ACG1", "ACG3"],
        "Duplicate": ["", "", "", "", "", ""],
        "Active/Inactive MOR": ["Active", "Active", "Active", "Active", "Active", "Active"],
        "Qualification/Education": ["12th", "12th", "12th", "12th", "ITI", "ITI"],
        "Exam Cycle": ["Jan 2026", "Jan 2026", "Jan 2026", "Jan 2026", "Jan 2026", "Feb 2026"],
        "SR No": ["1", "2", "3", "4", "5", "6"],
        "PRN": ["PRN01", "PRN02", "PRN03", "PRN04", "PRN05", "PRN06"],
        "DOE": ["", "", "", "", "", ""],
        "Medical No": ["M01", "M02", "M03", "M04", "M05", "M06"],
        "Aprentice No": ["A01", "A02", "A03", "A04", "A05", "A06"]
    }
    
    df = pd.DataFrame(layer_a_data)
    output = io.BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        df.to_excel(writer, sheet_name="Induction Data", index=False)
    output.seek(0)
    return output

def create_sample_layer_b_xlsx() -> io.BytesIO:
    """
    Creates an in-memory sample representing Source Layer B (Document Pending List, compliance/finance updates).
    Contains updated document checklists, bank metadata, and attrition markers.
    """
    layer_b_data = {
        "Per No": ["11102150", "11102151", "11102152", "11102153", "11102154", "11102155"],
        "Ticket No": ["11102150", "11102151", "11102152", "11102153", "11102154", "11102155"],
        "Full Name (As per Aadhar Card)": ["Aarav Sharma", "Priya Patel", "Vikram Singh", "Anjali Deshmukh", "Rahul Verma", "Sneha Reddy"],
        "Father Name": ["Ramesh Sharma", "Suresh Patel", "Mahendra Singh", "Ganesh Deshmukh", "Vijay Verma", "Krishna Reddy"],
        "Last Name ( Sir name )": ["Sharma", "Patel", "Singh", "Deshmukh", "Verma", "Reddy"],
        "Mother Name": ["Sunita Sharma", "Kokila Patel", "Savitri Singh", "Nalini Deshmukh", "Kiran Verma", "Laxmi Reddy"],
        "Gender": ["Male", "Female", "Male", "Female", "Male", "Female"],
        "Religion": ["Hindu", "Hindu", "Sikh", "Hindu", "Hindu", "Hindu"],
        "Cast Category": ["General", "OBC", "General", "OBC", "SC", "General"],
        "Blood Group": ["O+", "A+", "B+", "AB+", "O-", "A-"],
        "Monther Tounge": ["Hindi", "Gujarati", "Punjabi", "Marathi", "Hindi", "Telugu"],
        "Marital Status": ["Single", "Single", "Single", "Single", "Single", "Single"],
        "Date Of Birth (As per Aadhar)": ["2002-05-14", "2003-08-22", "2001-12-05", "2003-03-19", "2002-10-30", "2004-01-15"],
        "Contact Number (Aadhar Link No. )": ["9876543210", "8765432109", "7654321098", "9812345678", "8823456789", "7734567890"],
        "Alternate Mobile Number": ["9876543211", "8765432110", "", "9812345679", "", ""],
        "Emergency/Parents Contact No.": ["9876543211", "8765432110", "", "9812345679", "", ""],
        "E-Mail ID/ G-Mail Id": [
            "aarav@example.com", "priya@example.com", "vikram@example.com", 
            "anjali@example.com", "rahul@example.com", "sneha@example.com"
        ],
        "Full Adress (As per Aadhar)": ["Flat 101, Shanti Niketan", "Row House 4, Green Glen", "12/A, Metro Residency", "Plot 45, Hill View", "Sector 15, Vashi", "B-402, Royal Palms"],
        "City/ Village Name": ["Pune", "Mumbai", "New Delhi", "Nagpur", "Bangalore", "Hyderabad"],
        "District Name": ["   pune ", "Mumbai", "New Delhi", " Nagpur ", "Bangalore", "Hyderabad"],
        "State": ["MH", "MH", "DL", "MH", "KA", "TS"],
        "Pin Code/ Postal Code ( As per Aadhar)": ["411001", "400001", "110001", "440001", "560001", "500001"],
        "Current Address/ Local Address": ["Flat 101, Shanti Niketan", "Row House 4, Green Glen", "12/A, Metro Residency", "Plot 45, Hill View", "Sector 15, Vashi", "B-402, Royal Palms"],
        "Region Classification": ["Urban", "Urban", "Metro", "Semi-Urban", "Urban", "Urban"],
        "Quess Batch No": ["B-2026-A", "B-2026-A", "B-2026-B", "B-2026-B", "B-2026-A", "B-2026-C"],
        "DOJ": ["2026-01-10", "2026-01-10", "2026-01-15", "2026-01-15", "2026-01-10", "2026-02-01"],
        "DOA in PCU": ["2026-01-12", "2026-01-12", "2026-01-18", "2026-01-17", "2026-01-11", "2026-02-04"],
        "Trade/ Stream/ Branch": ["Machinist", "Electrical", "Electronics", "Machinist", "Fitter", "Computer ITI"],
        "10th Percentage": ["84.50%", "78.20%", "89.10 ℅", "65.40%", "Appear", "92.00%"],
        "10th Seat No./ Roll No.": ["S101", "S102", "S103", "S104", "S105", "S106"],
        "12th / ITI Percentage": ["79.30%", "Appear", "82.40%", "58.00%", "72.10%", "85.60%"],
        "12th / ITI Passing Year": ["2022", "2023", "2021", "2023", "2022", "2024"],
        "Last School/College/Institute/ITI Name": [
            "Pune Technical High", "St. Marys Mumbai", "Delhi Science Academy", 
            "Nagpur City School", "Bangalore Boys School", "Hyderabad Girls Poly"
        ],
        "Aadhar Card Number": ["123456789012", "234567890123", "345678901234", "456789012345", "567890123456", "678901234567"],
        "Pan Card Number": ["ABCDE1234F", "BCDEF2345G", "CDEFG3456H", "DEFGH4567I", "EFGHI5678J", "FGHIJ6789K"],
        "Bank Name": ["HDFC Bank", "State Bank of India", "ICICI Bank", "HDFC Bank", "Axis Bank", "State Bank of India"],
        "Bank Account No.": ["50100234129845", "11029384756", "002938471029", "50100345129876", "912010048291023", "33019283746"],
        "Bank Ifsc Code": ["HDFC0000104", "SBIN0001234", "ICIC0000029", "HDFC0000104", "UTIB0000056", "SBIN0004567"],
        "QuessReason": ["None", "None", "None", "Family Relocation", "None", "None"],
        "Reference Name": ["", "", "", "", "", ""],
        "Comment/Remark/Separated (Left)": ["None", "Leaving Certificate, Aadhaar Copy", "None", "Left - Family Relocation", "Marksheet copy", "None"],
        "PCU Admission (Present/Absent)": ["Present", "Absent", "Present", "Absent", "Present", "Present"],
        "Access control group": ["ACG1", "ACG1", "ACG2", "ACG2", "ACG1", "ACG3"],
        "Duplicate": ["", "", "", "", "", ""],
        "Active/Inactive MOR": ["Active", "Active", "Active", "Inactive", "Active", "Active"],
        "Qualification/Education": ["12th", "12th", "12th", "12th", "ITI", "ITI"],
        "Exam Cycle": ["Jan 2026", "Jan 2026", "Jan 2026", "Jan 2026", "Jan 2026", "Feb 2026"],
        "SR No": ["1", "2", "3", "4", "5", "6"],
        "PRN": ["PRN01", "PRN02", "PRN03", "PRN04", "PRN05", "PRN06"],
        "DOE": ["", "", "", "", "", ""],
        "Medical No": ["M01", "M02", "M03", "M04", "M05", "M06"],
        "Aprentice No": ["A01", "A02", "A03", "A04", "A05", "A06"]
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
