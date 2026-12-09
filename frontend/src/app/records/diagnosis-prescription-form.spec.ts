import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { DiagnosisPrescriptionForm } from './diagnosis-prescription-form';
import {
  AccessGrantStatus,
  AppointmentStatus,
  CreateDiagnosisResponse,
  CreatePrescriptionResponse,
  DiagnosisHistoryItem,
} from './record-write.models';
import { RecordWriteService } from './record-write.service';

const appointmentId = 7;

class RecordWriteServiceStub {
  readonly createDiagnosis = vi.fn();
  readonly createPrescription = vi.fn();
}

const savedDiagnosis: DiagnosisHistoryItem = {
  id: 'diagnosis-1',
  appointmentId,
  description: 'Acute pharyngitis',
  diagnosedAtUtc: '2026-12-06T09:15:00Z',
  prescriptions: [],
};

describe('DiagnosisPrescriptionForm', () => {
  let fixture: ComponentFixture<DiagnosisPrescriptionForm>;
  let component: DiagnosisPrescriptionForm;
  let service: RecordWriteServiceStub;

  beforeEach(async () => {
    service = new RecordWriteServiceStub();

    await TestBed.configureTestingModule({
      imports: [DiagnosisPrescriptionForm],
      providers: [{ provide: RecordWriteService, useValue: service }],
    }).compileComponents();

    fixture = TestBed.createComponent(DiagnosisPrescriptionForm);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('appointmentId', appointmentId);
  });

  async function render(
    grantStatus: AccessGrantStatus | null = 'Active',
    appointmentStatus: AppointmentStatus | null = 'InVisit',
    diagnoses: DiagnosisHistoryItem[] = [],
  ): Promise<void> {
    fixture.componentRef.setInput('grantStatus', grantStatus);
    fixture.componentRef.setInput('appointmentStatus', appointmentStatus);
    fixture.componentRef.setInput('initialDiagnoses', diagnoses);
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

  function submitForm(index: number): void {
    const form = fixture.nativeElement.querySelectorAll('form')[index] as HTMLFormElement;
    const event = new Event('submit', { bubbles: true, cancelable: true });

    // jsdom does not implement the browser's form-submission algorithm; cancelling the default action keeps the
    // event dispatch to the Angular handler only.
    event.preventDefault();
    form.dispatchEvent(event);
    fixture.detectChanges();
  }

  it('renders the diagnosis, medicine, dosage and notes fields with the server limits', async () => {
    await render();

    expect(element<HTMLTextAreaElement>('#diagnosis-description').maxLength).toBe(4000);
    expect(element<HTMLInputElement>('#prescription-medicine').maxLength).toBe(200);
    expect(element<HTMLInputElement>('#prescription-dosage').maxLength).toBe(200);
    expect(element<HTMLTextAreaElement>('#prescription-notes').maxLength).toBe(1000);
    expect(element<HTMLLabelElement>('label[for="diagnosis-description"]').textContent).toContain(
      'Diagnosis description',
    );
  });

  it('locks the form when no access grant is active', async () => {
    await render(null, null);

    expect(component.isWritable()).toBe(false);
    expect(component.diagnosisForm.disabled).toBe(true);
    expect(element<HTMLTextAreaElement>('#diagnosis-description').disabled).toBe(true);
    expect(text('.notice')).toContain('locked');
  });

  it('locks the form when the grant ended or the appointment is not in visit', async () => {
    await render('Ended', 'InVisit');

    expect(component.isWritable()).toBe(false);
    expect(component.diagnosisForm.disabled).toBe(true);

    await render('Active', 'Booked');

    expect(component.isWritable()).toBe(false);
    expect(component.diagnosisForm.disabled).toBe(true);
  });

  it('enables the form during the visit and during the post-completion grace window', async () => {
    await render('Active', 'InVisit');

    expect(component.isWritable()).toBe(true);
    expect(component.diagnosisForm.enabled).toBe(true);

    await render('Active', 'Completed');

    expect(component.isWritable()).toBe(true);
    expect(component.diagnosisForm.enabled).toBe(true);
  });

  it('requires a non-blank diagnosis and enforces the 4,000 character limit', async () => {
    await render();

    component.descriptionControl.setValue('   ');
    expect(component.descriptionControl.hasError('blank')).toBe(true);

    component.descriptionControl.setValue('a'.repeat(4001));
    expect(component.descriptionControl.hasError('maxlength')).toBe(true);

    component.descriptionControl.setValue('a'.repeat(4000));
    expect(component.descriptionControl.valid).toBe(true);
  });

  it('shows the field error after a blocked submit and does not call the API', async () => {
    await render();
    component.descriptionControl.setValue('');

    submitForm(0);

    expect(component.descriptionControl.touched).toBe(true);
    expect(text('#diagnosis-description-error')).toContain('required');
    expect(service.createDiagnosis).not.toHaveBeenCalled();
  });

  it('never calls the API while the grant is not active', async () => {
    await render('Expired', 'InVisit');
    component.descriptionControl.setValue('Text that must not leave the browser');

    submitForm(0);

    expect(service.createDiagnosis).not.toHaveBeenCalled();
  });

  it('saves a trimmed diagnosis, clears the field and keeps the history in sync', async () => {
    service.createDiagnosis.mockReturnValue(
      of({ id: 'diagnosis-1', appointmentId, diagnosedAtUtc: '2026-12-06T09:15:00Z' }),
    );
    await render();

    component.descriptionControl.setValue('  Acute pharyngitis  ');
    submitForm(0);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(service.createDiagnosis).toHaveBeenCalledWith(appointmentId, {
      description: 'Acute pharyngitis',
    });
    expect(component.descriptionControl.value).toBe('');
    expect(component.diagnoses()).toHaveLength(1);
    expect(component.diagnoses()[0].description).toBe('Acute pharyngitis');
    expect(component.selectedDiagnosisId()).toBe('diagnosis-1');
    expect(text('.alert-success')).toContain('Diagnosis saved');
    expect(text('.history-description')).toBe('Acute pharyngitis');
  });

  it('keeps the typed text when the save is refused', async () => {
    service.createDiagnosis.mockReturnValue(throwError(() => new Error('Forbidden')));
    await render();

    component.descriptionControl.setValue('Text that must survive a failure');
    submitForm(0);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.descriptionControl.value).toBe('Text that must survive a failure');
    expect(component.diagnoses()).toHaveLength(0);
    expect(text('.alert-error')).toContain('could not be saved');
  });

  it('keeps the prescription form locked until a diagnosis is selected', async () => {
    await render('Active', 'InVisit', [savedDiagnosis]);

    expect(component.prescriptionForm.disabled).toBe(true);

    component.selectDiagnosis({ target: { value: 'diagnosis-1' } } as unknown as Event);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.prescriptionForm.enabled).toBe(true);
  });

  it('saves a prescription against the selected diagnosis and updates its history row', async () => {
    service.createPrescription.mockReturnValue(
      of({ id: 'prescription-1', diagnosisId: 'diagnosis-1' }),
    );
    await render('Active', 'InVisit', [savedDiagnosis]);
    component.selectDiagnosis({ target: { value: 'diagnosis-1' } } as unknown as Event);
    fixture.detectChanges();
    await fixture.whenStable();

    component.medicineNameControl.setValue('  Paracetamol ');
    component.dosageControl.setValue(' 500 mg ');
    component.notesControl.setValue('   ');
    submitForm(1);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(service.createPrescription).toHaveBeenCalledWith('diagnosis-1', {
      medicineName: 'Paracetamol',
      dosage: '500 mg',
      notes: null,
    });
    expect(component.diagnoses()[0].prescriptions).toEqual([
      { id: 'prescription-1', medicineName: 'Paracetamol', dosage: '500 mg', notes: null },
    ]);
    expect(text('.alert-success')).toContain('Prescription saved');
    expect(component.medicineNameControl.value).toBe('');
    expect(component.dosageControl.value).toBe('');
    expect(component.notesControl.value).toBe('');
  });

  it('resets both forms and the selection when the appointment changes', async () => {
    await render('Active', 'InVisit', [savedDiagnosis]);

    component.descriptionControl.setValue('Patient A diagnosis');
    component.selectDiagnosis({ target: { value: 'diagnosis-1' } } as unknown as Event);
    component.medicineNameControl.setValue('Paracetamol');

    fixture.componentRef.setInput('appointmentId', 8);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.descriptionControl.value).toBe('');
    expect(component.medicineNameControl.value).toBe('');
    expect(component.selectedDiagnosisId()).toBeNull();
    expect(component.diagnoses()).toHaveLength(0);
  });

  it('ignores a pending diagnosis response after the appointment changes', async () => {
    const pending = new Subject<CreateDiagnosisResponse>();
    service.createDiagnosis.mockReturnValue(pending.asObservable());
    await render('Active', 'InVisit');

    component.descriptionControl.setValue('Patient A diagnosis');
    component.saveDiagnosis();
    expect(service.createDiagnosis).toHaveBeenCalledWith(appointmentId, {
      description: 'Patient A diagnosis',
    });

    fixture.componentRef.setInput('appointmentId', 8);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    component.descriptionControl.setValue('Patient B diagnosis');
    pending.next({
      id: 'diagnosis-patient-a',
      appointmentId,
      diagnosedAtUtc: '2026-12-09T10:00:00Z',
    });
    pending.complete();
    fixture.detectChanges();

    expect(component.diagnoses()).toEqual([]);
    expect(component.selectedDiagnosisId()).toBeNull();
    expect(component.descriptionControl.value).toBe('Patient B diagnosis');
    expect(fixture.nativeElement.querySelector('.alert-success')).toBeNull();
  });

  it('ignores a pending diagnosis failure after the appointment changes', async () => {
    const pending = new Subject<CreateDiagnosisResponse>();
    service.createDiagnosis.mockReturnValue(pending.asObservable());
    await render('Active', 'InVisit');

    component.descriptionControl.setValue('Patient A diagnosis');
    component.saveDiagnosis();

    fixture.componentRef.setInput('appointmentId', 8);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    component.descriptionControl.setValue('Patient B diagnosis');
    pending.error(new Error('late failure'));
    fixture.detectChanges();

    expect(component.descriptionControl.value).toBe('Patient B diagnosis');
    expect(fixture.nativeElement.querySelector('.alert-error')).toBeNull();
  });

  it('ignores a pending prescription response after the appointment changes', async () => {
    const pending = new Subject<CreatePrescriptionResponse>();
    service.createPrescription.mockReturnValue(pending.asObservable());
    const nextVisitDiagnosis: DiagnosisHistoryItem = {
      id: 'diagnosis-8',
      appointmentId: 8,
      description: 'Patient B diagnosis',
      diagnosedAtUtc: '2026-12-09T10:00:00Z',
      prescriptions: [],
    };

    await render('Active', 'InVisit', [savedDiagnosis]);
    component.selectDiagnosis({ target: { value: 'diagnosis-1' } } as unknown as Event);
    component.medicineNameControl.setValue('Paracetamol');
    component.dosageControl.setValue('500 mg');
    component.savePrescription();
    expect(service.createPrescription).toHaveBeenCalledWith('diagnosis-1', {
      medicineName: 'Paracetamol',
      dosage: '500 mg',
      notes: null,
    });

    fixture.componentRef.setInput('appointmentId', 8);
    fixture.componentRef.setInput('initialDiagnoses', [nextVisitDiagnosis]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    component.selectDiagnosis({ target: { value: 'diagnosis-8' } } as unknown as Event);
    fixture.detectChanges();
    component.medicineNameControl.setValue('Ibuprofen');
    component.dosageControl.setValue('400 mg');

    pending.next({ id: 'prescription-patient-a', diagnosisId: 'diagnosis-1' });
    pending.complete();
    fixture.detectChanges();

    expect(component.medicineNameControl.value).toBe('Ibuprofen');
    expect(component.dosageControl.value).toBe('400 mg');
    expect(component.diagnoses().map((diagnosis) => diagnosis.id)).toEqual(['diagnosis-8']);
    expect(component.diagnoses()[0].prescriptions).toEqual([]);
    expect(fixture.nativeElement.querySelector('.alert-success')).toBeNull();
  });

  it('blocks a prescription when the selected diagnosis is no longer on screen', async () => {
    await render('Active', 'InVisit', [savedDiagnosis]);
    component.selectDiagnosis({ target: { value: 'diagnosis-1' } } as unknown as Event);
    component.medicineNameControl.setValue('Paracetamol');
    component.dosageControl.setValue('500 mg');

    fixture.componentRef.setInput('initialDiagnoses', []);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.selectedDiagnosis()).toBeNull();
    expect(component.canSavePrescription()).toBe(false);

    submitForm(1);

    expect(service.createPrescription).not.toHaveBeenCalled();
  });

  it('shows only the current appointment rows when the parent passes the full record history', async () => {
    const earlierVisit: DiagnosisHistoryItem = {
      ...savedDiagnosis,
      id: 'diagnosis-patient-a',
      appointmentId: 99,
      description: 'Earlier visit diagnosis',
    };

    await render('Active', 'InVisit', [earlierVisit, savedDiagnosis]);

    expect(component.diagnoses()).toHaveLength(1);
    expect(component.diagnoses()[0].id).toBe('diagnosis-1');
  });

  it('explains the still-open form during the post-completion grace window', async () => {
    await render('Active', 'Completed');

    expect(component.isPostCompletionWindow()).toBe(true);
    expect(text('.notice')).toContain('15 minutes');
  });

  it('rejects a blank medicine and a dosage or note over the limit', async () => {
    await render('Active', 'InVisit', [savedDiagnosis]);
    component.selectDiagnosis({ target: { value: 'diagnosis-1' } } as unknown as Event);
    fixture.detectChanges();
    await fixture.whenStable();

    component.medicineNameControl.setValue('  ');
    expect(component.medicineNameControl.hasError('blank')).toBe(true);

    component.dosageControl.setValue('a'.repeat(201));
    expect(component.dosageControl.hasError('maxlength')).toBe(true);

    component.notesControl.setValue('a'.repeat(1001));
    expect(component.notesControl.hasError('maxlength')).toBe(true);

    submitForm(1);

    expect(service.createPrescription).not.toHaveBeenCalled();
  });
});
