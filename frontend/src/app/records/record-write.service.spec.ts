import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { RecordWriteService } from './record-write.service';

describe('RecordWriteService', () => {
  let service: RecordWriteService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(RecordWriteService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('posts a diagnosis to the appointment-scoped endpoint with the plaintext text only', () => {
    const diagnosedAtUtc = '2026-12-06T09:15:00Z';
    let responseBody: unknown;

    service.createDiagnosis(42, { description: 'Acute pharyngitis' }).subscribe((response) => {
      responseBody = response;
    });

    const request = httpMock.expectOne({
      method: 'POST',
      url: '/api/appointments/42/diagnoses',
    });

    expect(request.request.body).toEqual({ description: 'Acute pharyngitis' });

    request.flush({ id: 'diagnosis-1', appointmentId: 42, diagnosedAtUtc });

    expect(responseBody).toEqual({ id: 'diagnosis-1', appointmentId: 42, diagnosedAtUtc });
  });

  it('posts a prescription to the diagnosis-scoped endpoint and keeps an empty note as null', () => {
    let responseBody: unknown;

    service
      .createPrescription('diagnosis-1', {
        medicineName: 'Paracetamol',
        dosage: '500 mg',
        notes: null,
      })
      .subscribe((response) => {
        responseBody = response;
      });

    const request = httpMock.expectOne({
      method: 'POST',
      url: '/api/diagnoses/diagnosis-1/prescriptions',
    });

    expect(request.request.body).toEqual({
      medicineName: 'Paracetamol',
      dosage: '500 mg',
      notes: null,
    });

    request.flush({ id: 'prescription-1', diagnosisId: 'diagnosis-1' });

    expect(responseBody).toEqual({ id: 'prescription-1', diagnosisId: 'diagnosis-1' });
  });

  it('surfaces a refusal to the caller instead of swallowing it', () => {
    let failed = false;

    service.createDiagnosis(42, { description: 'Acute pharyngitis' }).subscribe({
      error: () => {
        failed = true;
      },
    });

    const request = httpMock.expectOne('/api/appointments/42/diagnoses');
    request.flush(
      { title: 'You cannot access this record.' },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(failed).toBe(true);
  });
});
