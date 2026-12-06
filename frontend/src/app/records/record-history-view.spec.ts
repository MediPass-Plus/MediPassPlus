import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { RecordHistory } from './record-history.models';
import { RecordHistoryService } from './record-history.service';
import { RecordHistoryView } from './record-history-view';

class RecordHistoryServiceStub {
  readonly getForAppointment = vi.fn();
  readonly getForPatient = vi.fn();
}

const historyFixture: RecordHistory = {
  medicalRecordId: 'record-1',
  recordCreatedAtUtc: '2026-01-01T00:00:00Z',
  diagnoses: {
    items: [
      {
        id: 'diagnosis-1',
        appointmentId: 7,
        description: 'Acute pharyngitis',
        diagnosedAtUtc: '2026-12-06T09:15:00Z',
        supersedesDiagnosisId: null,
        prescriptions: [
          {
            id: 'prescription-1',
            medicineName: 'Paracetamol',
            dosage: '500 mg',
            notes: 'after food',
            supersedesPrescriptionId: null,
          },
        ],
      },
    ],
    totalCount: 1,
    page: 1,
    pageSize: 20,
  },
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

describe('RecordHistoryView', () => {
  let fixture: ComponentFixture<RecordHistoryView>;
  let component: RecordHistoryView;
  let service: RecordHistoryServiceStub;

  beforeEach(async () => {
    service = new RecordHistoryServiceStub();
    service.getForAppointment.mockReturnValue(of(historyFixture));
    service.getForPatient.mockReturnValue(of(historyFixture));

    await TestBed.configureTestingModule({
      imports: [RecordHistoryView],
      providers: [{ provide: RecordHistoryService, useValue: service }],
    }).compileComponents();

    fixture = TestBed.createComponent(RecordHistoryView);
    component = fixture.componentInstance;
  });

  async function render(
    viewer: 'doctor' | 'patient',
    appointmentId: number | null = null,
    pageSize = 20,
    reportPageSize = 20,
  ): Promise<void> {
    fixture.componentRef.setInput('viewer', viewer);
    fixture.componentRef.setInput('appointmentId', appointmentId);
    fixture.componentRef.setInput('pageSize', pageSize);
    fixture.componentRef.setInput('reportPageSize', reportPageSize);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function element<T extends Element>(selector: string): T {
    const found = fixture.nativeElement.querySelector(selector) as T | null;

    if (found === null) {
      throw new Error(`Element not found: ${selector}`);
    }

    return found;
  }

  function text(selector: string): string {
    return element<HTMLElement>(selector).textContent?.trim() ?? '';
  }

  function textOfAll(selector: string): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(selector) as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
  }

  it('loads the visit history for a doctor and renders diagnoses, prescriptions and report metadata', async () => {
    await render('doctor', 7);

    expect(service.getForAppointment).toHaveBeenCalledWith(7, 1, 1, 20, 20);
    expect(service.getForPatient).not.toHaveBeenCalled();
    expect(text('h2')).toBe('Visit history');
    expect(text('.description')).toBe('Acute pharyngitis');
    expect(text('.medicine')).toBe('Paracetamol');
    expect(text('.dosage')).toBe('500 mg');
    expect(text('.notes')).toBe('after food');
    expect(text('.report-type')).toBe('PDF');
    expect(text('.report-size')).toBe('2.0 KB');
    expect(text('.report-date')).toContain('Uploaded');
  });

  it("loads the patient's own history without an appointment or a patient identifier", async () => {
    await render('patient');

    expect(service.getForPatient).toHaveBeenCalledWith(1, 1, 20, 20);
    expect(service.getForAppointment).not.toHaveBeenCalled();
    expect(text('h2')).toBe('My medical history');
    expect(text('.description')).toBe('Acute pharyngitis');
  });

  it('says the lists are empty instead of rendering a blank area', async () => {
    const empty: RecordHistory = {
      ...historyFixture,
      diagnoses: { items: [], totalCount: 0, page: 1, pageSize: 20 },
      reports: { items: [], totalCount: 0, page: 1, pageSize: 20 },
    };
    service.getForAppointment.mockReturnValue(of(empty));

    await render('doctor', 7);

    expect(textOfAll('.empty')).toEqual([
      'No diagnoses have been recorded for this visit.',
      'No reports have been uploaded.',
    ]);
  });

  it('shows a clear refusal for a doctor without an active grant', async () => {
    service.getForAppointment.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 403 })),
    );

    await render('doctor', 7);

    expect(text('.refusal-title')).toBe('Access is not active');
    expect(text('.refusal-message')).toContain('access grant is not active');
    expect(text('.history-view')).not.toContain('Acute pharyngitis');
    expect(component.history()).toBeNull();
  });

  for (const { status, title } of [
    { status: 401, title: 'Session expired' },
    { status: 409, title: 'Record unavailable' },
    { status: 500, title: 'Could not load the record' },
  ]) {
    it(`maps a ${status} answer to "${title}"`, async () => {
      service.getForAppointment.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status })),
      );

      await render('doctor', 7);

      expect(text('.refusal-title')).toBe(title);
      expect(component.history()).toBeNull();
    });
  }

  it('refuses a doctor view that has no appointment to load', async () => {
    await render('doctor');

    expect(text('.refusal-title')).toBe('No visit selected');
    expect(service.getForAppointment).not.toHaveBeenCalled();
  });

  it('pages the diagnoses independently from the reports', async () => {
    const manyDiagnoses = (page: number): RecordHistory => ({
      ...historyFixture,
      diagnoses: { ...historyFixture.diagnoses, page, totalCount: 45, pageSize: 20 },
    });

    service.getForAppointment
      .mockReturnValueOnce(of(manyDiagnoses(1)))
      .mockReturnValueOnce(of(manyDiagnoses(2)))
      .mockReturnValue(of(manyDiagnoses(3)));

    await render('doctor', 7);

    expect(text('.diagnoses-pager .page-status')).toContain('Page 1 of 3');
    expect(element<HTMLButtonElement>('.diagnoses-pager .previous').disabled).toBe(true);

    element<HTMLButtonElement>('.diagnoses-pager .next').click();
    fixture.detectChanges();

    expect(service.getForAppointment).toHaveBeenLastCalledWith(7, 2, 1, 20, 20);
    expect(text('.diagnoses-pager .page-status')).toContain('Page 2 of 3');
    expect(element<HTMLButtonElement>('.diagnoses-pager .previous').disabled).toBe(false);
  });

  it('pages the reports without moving the diagnoses page', async () => {
    const manyReports = (reportPage: number): RecordHistory => ({
      ...historyFixture,
      reports: { ...historyFixture.reports, page: reportPage, totalCount: 60, pageSize: 20 },
    });

    service.getForAppointment
      .mockReturnValueOnce(of(manyReports(1)))
      .mockReturnValue(of(manyReports(2)));

    await render('doctor', 7);

    element<HTMLButtonElement>('.reports-pager .next').click();
    fixture.detectChanges();

    expect(service.getForAppointment).toHaveBeenLastCalledWith(7, 1, 2, 20, 20);
    expect(text('.reports-pager .page-status')).toContain('Page 2 of 3');
  });

  it('shows a loading state until the record arrives', async () => {
    const pending = new Subject<RecordHistory>();
    service.getForAppointment.mockReturnValue(pending.asObservable());

    await render('doctor', 7);

    expect(text('.status')).toContain('Loading the record');

    pending.next(historyFixture);
    pending.complete();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.status')).toBeNull();
    expect(text('.description')).toBe('Acute pharyngitis');
    expect(component.loading()).toBe(false);
  });
});
