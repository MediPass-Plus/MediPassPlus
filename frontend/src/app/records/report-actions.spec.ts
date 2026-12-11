import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { ReportActions } from './report-actions';
import { ReportAccessService } from './report-access.service';
import { ReportMetadata } from './report.models';

class ReportAccessServiceStub {
  readonly busyReportId = signal<string | null>(null);
  readonly errorReportId = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly view = vi.fn();
  readonly download = vi.fn();
}

const metadata: ReportMetadata = {
  id: 'report-1',
  contentType: 'application/pdf',
  sizeBytes: 2048,
  uploadedAtUtc: '2026-12-06T09:00:00Z',
  uploadedByUserId: 'user-1',
};

describe('ReportActions', () => {
  let fixture: ComponentFixture<ReportActions>;
  let component: ReportActions;
  let access: ReportAccessServiceStub;

  beforeEach(async () => {
    access = new ReportAccessServiceStub();

    await TestBed.configureTestingModule({
      imports: [ReportActions],
      providers: [{ provide: ReportAccessService, useValue: access }],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportActions);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('report', metadata);
    fixture.detectChanges();
  });

  it('asks the shared service to view or download this report', () => {
    const view = fixture.nativeElement.querySelector('.view') as HTMLButtonElement;
    const download = fixture.nativeElement.querySelector('.download') as HTMLButtonElement;

    expect(view.getAttribute('aria-describedby')).toBe('report-summary-report-1');
    expect(download.getAttribute('aria-describedby')).toBe('report-summary-report-1');

    view.click();
    download.click();

    expect(access.view).toHaveBeenCalledWith(metadata);
    expect(access.download).toHaveBeenCalledWith(metadata);
  });

  it('disables both actions while any report is in flight', () => {
    access.busyReportId.set('report-1');
    fixture.detectChanges();

    expect((fixture.nativeElement.querySelector('.view') as HTMLButtonElement).disabled).toBe(true);
    expect((fixture.nativeElement.querySelector('.download') as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('renders a refusal only on the row that asked for the report', () => {
    access.errorReportId.set('another-report');
    access.errorMessage.set('Not available.');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.report-error')).toBeNull();

    access.errorReportId.set('report-1');
    fixture.detectChanges();

    expect(
      (fixture.nativeElement.querySelector('.report-error') as HTMLElement).textContent,
    ).toContain('Not available.');
  });
});
