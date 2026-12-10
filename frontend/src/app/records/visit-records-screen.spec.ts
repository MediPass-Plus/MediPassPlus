import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { BehaviorSubject, of } from 'rxjs';

import { RecordHistory } from './record-history.models';
import { RecordHistoryService } from './record-history.service';
import { RecordHistoryView } from './record-history-view';
import { ReportService } from './report.service';
import { ReportUploadView } from './report-upload-view';
import { VisitRecordsScreen } from './visit-records-screen';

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

describe('VisitRecordsScreen', () => {
  let fixture: ComponentFixture<VisitRecordsScreen>;
  let history: RecordHistoryServiceStub;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  async function create(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [VisitRecordsScreen],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params.asObservable() } },
        { provide: RecordHistoryService, useValue: history },
        { provide: ReportService, useValue: new ReportServiceStub() },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(VisitRecordsScreen);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    history = new RecordHistoryServiceStub();
    history.getForAppointment.mockReturnValue(of(historyFixture));
    params = new BehaviorSubject(convertToParamMap({}));
  });

  it('opens the visit from the route and gives the upload control its record id', async () => {
    params.next(convertToParamMap({ appointmentId: '7' }));
    await create();

    expect(history.getForAppointment).toHaveBeenCalledWith(7, 1, 1, 20, 20);

    const upload = fixture.debugElement.query(By.directive(ReportUploadView))
      .componentInstance as ReportUploadView;

    expect(upload.recordId()).toBe('record-1');
    expect(fixture.nativeElement.querySelectorAll('.reports').length).toBe(1);
    expect(fixture.nativeElement.querySelector('app-report-actions')).not.toBeNull();
  });

  it('asks for an appointment id when the route has none and refuses a non-numeric id', async () => {
    await create();

    expect(history.getForAppointment).not.toHaveBeenCalled();

    const screen = fixture.componentInstance;
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;

    expect(form).not.toBeNull();

    screen.appointmentInput.set('not-a-number');
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(screen.inputError()).toContain('numeric appointment id');
  });

  it('navigates to the typed appointment id', async () => {
    await create();

    const screen = fixture.componentInstance;
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    screen.appointmentInput.set(' 42 ');
    screen.openVisit(new Event('submit'));

    expect(navigate).toHaveBeenCalledWith(['/doctor/visits', 42]);
  });

  it('refreshes the history after an upload under the same grant', async () => {
    params.next(convertToParamMap({ appointmentId: '7' }));
    await create();

    const historyView = fixture.debugElement.query(By.directive(RecordHistoryView))
      .componentInstance as RecordHistoryView;
    const refresh = vi.spyOn(historyView, 'refresh');

    fixture.componentInstance.onUploaded();

    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
