import sys
import io
import os
import pandas as pd
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.main import app, get_db
from app.database import Base
from app.generate_samples import create_sample_layer_a_xlsx, create_sample_layer_b_xlsx
from app.models import Student, StudentAttendanceLedger, Finance

def run_multi_upload_tests():
    print("--- STARTING MULTI-FILE UPLOAD INTEGRATION TESTS ---")
    
    # 1. Create a separate test engine
    test_db_url = "sqlite:///./test_erp_multi.db"
    test_engine = create_engine(test_db_url, connect_args={"check_same_thread": False})
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    
    # Reset database schemas
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    
    # Override get_db in FastAPI app
    def override_get_db():
        db = TestSessionLocal()
        try:
            yield db
        finally:
            db.close()
            
    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    
    db = TestSessionLocal()
    
    try:
        # 2. Seed student profiles first using Layer A & Layer B
        print("[SETUP] Seeding student demographic and compliance data...")
        layer_a_bytes = create_sample_layer_a_xlsx().read()
        layer_b_bytes = create_sample_layer_b_xlsx().read()
        
        # Post single Layer A
        res_a = client.post("/api/v1/sync/upload", files={"file": ("layerA.xlsx", layer_a_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
        assert res_a.status_code == 200, f"Setup Layer A failed: {res_a.json()}"
        
        # Post single Layer B
        res_b = client.post("/api/v1/sync/upload?override=true", files={"file": ("layerB.xlsx", layer_b_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
        assert res_b.status_code == 200, f"Setup Layer B failed: {res_b.json()}"
        
        # Verify student profiles loaded
        students = db.query(Student).all()
        assert len(students) == 6, f"Expected 6 students, found {len(students)}"
        print("  -> SETUP SUCCESS! 6 students seeded.")
        
        # 3. Create two separate attendance sheets (Part 1 and Part 2)
        print("[TEST 1] Generating multi-part daily attendance spreadsheets...")
        # Part 1: Records for student 11102150 for days 1-10
        p1_data = {
            "Per No": ["11102150"] * 10,
            "Date": [f"2026-05-{i:02d}" for i in range(1, 11)],
            "Remarks": ["Present"] * 10,
            "Shift": ["Day Shift"] * 10,
            "PSA Text": ["PSA CNC-01"] * 10
        }
        df_p1 = pd.DataFrame(p1_data)
        out_p1 = io.BytesIO()
        with pd.ExcelWriter(out_p1, engine="openpyxl") as writer:
            df_p1.to_excel(writer, sheet_name="PNPC Daily Attendance", index=False)
        out_p1.seek(0)
        p1_bytes = out_p1.read()
        
        # Part 2: Records for student 11102150 for days 11-17, and student 11102151 for days 1-5
        p2_data = {
            "Per No": ["11102150"] * 7 + ["11102151"] * 5,
            "Date": [f"2026-05-{i:02d}" for i in range(11, 18)] + [f"2026-05-{i:02d}" for i in range(1, 6)],
            "Remarks": ["Present"] * 6 + ["Absent"] + ["Present"] * 5,
            "Shift": ["Day Shift"] * 7 + ["General Shift"] * 5,
            "PSA Text": ["PSA CNC-01"] * 7 + ["PSA Assembly"] * 5
        }
        df_p2 = pd.DataFrame(p2_data)
        out_p2 = io.BytesIO()
        with pd.ExcelWriter(out_p2, engine="openpyxl") as writer:
            df_p2.to_excel(writer, sheet_name="PNPC Daily Attendance", index=False)
        out_p2.seek(0)
        p2_bytes = out_p2.read()
        
        # 4. Upload both files simultaneously (override = False)
        print("[TEST 2] Uploading both parts simultaneously with override=False (No Conflicts Expected)...")
        res_multi = client.post(
            "/api/v1/sync/upload-multiple?override=false",
            files=[
                ("files", ("attendance_part1.xlsx", p1_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
                ("files", ("attendance_part2.xlsx", p2_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
            ]
        )
        assert res_multi.status_code == 200, f"Multi upload failed: {res_multi.json()}"
        data_multi = res_multi.json()
        assert data_multi["success"] is True
        assert data_multi["records_processed"] == 22, f"Expected 22 records, got {data_multi['records_processed']}"
        print(f"  -> SUCCESS! Processed {data_multi['records_processed']} records across {len(data_multi['files_processed'])} files.")
        
        # Print Finance records
        db.close()
        db = TestSessionLocal()
        print("DEBUG: All Finance records in DB after upload-multiple:")
        for f in db.query(Finance).all():
            print(f"  -> Student ID: {f.student_id}, Ticket No: {f.student.ticket_no if f.student else 'N/A'}, Per No: {f.student.per_no if f.student else 'N/A'}, Eligible: {f.attendance_payout_eligible}")
        
        # 5. Check database state and eligibility calculations
        # Student 11102150 has 16 presents (payout eligible = True)
        # Student 11102151 has 5 presents (payout eligible = False)
        db.close()
        db = TestSessionLocal()
        
        student_50 = db.query(Student).filter(Student.per_no == "11102150").first()
        student_51 = db.query(Student).filter(Student.per_no == "11102151").first()
        
        # Debug prints
        p_count_50 = db.query(StudentAttendanceLedger).filter(
            StudentAttendanceLedger.student_id == student_50.student_id,
            StudentAttendanceLedger.status == "Present"
        ).count()
        all_logs_50 = db.query(StudentAttendanceLedger).filter(StudentAttendanceLedger.student_id == student_50.student_id).all()
        print(f"DEBUG: Student 50 presents count: {p_count_50}")
        print(f"DEBUG: Student 50 all logs dates/status: {[(log.date, log.status) for log in all_logs_50]}")
        print(f"DEBUG: Student 50 eligible: {student_50.finance.attendance_payout_eligible}")
        
        assert student_50.finance.attendance_payout_eligible is True, "Student 11102150 should be eligible for stipend (16 presents)"
        assert student_51.finance.attendance_payout_eligible is False, "Student 11102151 should NOT be eligible for stipend (5 presents)"
        print("  -> SUCCESS! Stipend payout eligibility verified correctly.")
        
        # 6. Test Collision Block (Re-uploading without override = False)
        print("[TEST 3] Testing collision interceptor (Re-uploading duplicate sheets)...")
        res_conflict = client.post(
            "/api/v1/sync/upload-multiple?override=false",
            files=[
                ("files", ("attendance_part1.xlsx", p1_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
            ]
        )
        assert res_conflict.status_code == 409, f"Expected 409 conflict, got: {res_conflict.status_code}"
        conflict_json = res_conflict.json()
        assert "conflicts" in conflict_json["detail"]
        assert len(conflict_json["detail"]["conflicts"]) > 0
        print("  -> SUCCESS! Duplicate checked. Blocked dual-upload collision cleanly.")
        
        # 7. Test Collision Bypass (Re-uploading with override = True)
        print("[TEST 4] Testing override (Re-uploading duplicate sheets with override=True)...")
        res_override = client.post(
            "/api/v1/sync/upload-multiple?override=true",
            files=[
                ("files", ("attendance_part1.xlsx", p1_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
            ]
        )
        assert res_override.status_code == 200, f"Override upload failed: {res_override.json()}"
        print("  -> SUCCESS! Override bypassed duplicates successfully.")
        
        print("--- ALL MULTI-FILE UPLOAD INTEGRATION TESTS PASSED SUCCESSFULLY! ---")
        
    finally:
        db.close()
        # Clean up test database file
        test_db_file = "./test_erp_multi.db"
        if os.path.exists(test_db_file):
            os.remove(test_db_file)
        # Restore app dependency override
        app.dependency_overrides.clear()

if __name__ == "__main__":
    run_multi_upload_tests()
