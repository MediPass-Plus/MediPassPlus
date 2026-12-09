import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';

import { RecordHistory } from './record-history.models';
import { RecordHistoryService } from './record-history.service';
import { RecordHistoryView } from './record-history-view';
import { PatientRecordsScreen } from './patient-records-screen';
import { ReportService } from './report.service';
import { ReportUploadView } from './report-upload-view';

class RecordHistoryServiceStub {
  readonly getForAppointment = vi.fn();
  readonly getForPatient = vi.fn();
}

class ReportServiceStub {
  readonly upload = vi.fn();
  readonly download = vi.fn();
}

const historyFixture: RecordHistory = {
  medicalRecordId: 'record-1',
  recordCreatedAtUtc: '2026-01-01T00:00:00Z',
  diagnoses: { items: [], totalCount: 0, page: 1, pageSize: 20 },
  reports: {
    items: [
      {
        id: 'report-1',
        contentType: 'application/pdf',
        sizeBytes: 2048,
        uploadedAtUtc: '2026-12-05T08:00:00Z',
        uploadedByUserId: 'user-1',
      },
    ],
    totalCount: 1,
    page: 1,
    pageSize: 20,
  },
};

describe('PatientRecordsScreen', () => {
  let fixture: ComponentFixture<PatientRecordsScreen>;
  let history: RecordHistoryServiceStub;

  beforeEach(async () => {
    history = new RecordHistoryServiceStub();
    history.getForPatient.mockReturnValue(of(historyFixture));

    await TestBed.configureTestingModule({
      imports: [PatientRecordsScreen],
      providers: [
        { provide: RecordHistoryService, useValue: history },
        { provide: ReportService, useValue: new ReportServiceStub() },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PatientRecordsScreen);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('reads the patient record once and gives the upload control its record id', () => {
    expect(history.getForPatient).toHaveBeenCalledTimes(1);
    expect(history.getForPatient).toHaveBeenCalledWith(1, 1, 20, 20);

    const upload = fixture.debugElement.query(By.directive(ReportUploadView))
      .componentInstance as ReportUploadView;

    expect(upload.recordId()).toBe('record-1');
  });

  it('renders the patient history, one paged report list and the upload control', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toContain('My medical record');
    expect(element.querySelector('app-record-history-view')).not.toBeNull();
    expect(element.querySelector('app-report-upload-view')).not.toBeNull();
    expect(element.querySelectorAll('.reports').length).toBe(1);
    expect(element.querySelector('app-report-actions')).not.toBeNull();
  });

  it('passes the patient viewer to the shared history component', () => {
    const historyView = fixture.debugElement.query(By.directive(RecordHistoryView))
      .componentInstance as RecordHistoryView;

    expect(historyView.viewer()).toBe('patient');
  });

  it('refreshes the history after an upload so the new report appears in the owned list', () => {
    const historyView = fixture.debugElement.query(By.directive(RecordHistoryView))
      .componentInstance as RecordHistoryView;
    const refresh = vi.spyOn(historyView, 'refresh');

    fixture.componentInstance.onUploaded();

    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
