import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';

import {
  AccessGrantStatus,
  AppointmentStatus,
  CreateDiagnosisResponse,
  CreatePrescriptionResponse,
  DIAGNOSIS_DESCRIPTION_MAX_LENGTH,
  DOSAGE_MAX_LENGTH,
  DiagnosisHistoryItem,
  MEDICINE_NAME_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  PrescriptionHistoryItem,
  isRecordWritable,
} from './record-write.models';
import { RecordWriteService } from './record-write.service';

/**
 * Rejects an empty value and a value that is only whitespace, so a required field cannot be satisfied by spaces.
 * FluentValidation's `NotEmpty` on the server is the authoritative rule; this only spares the doctor a round trip.
 */
function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim().length > 0 ? null : { blank: true };
}

/**
 * The F7 diagnosis and prescription form (FR-REC-03, FR-REC-04, NFR-USA-01).
 *
 * The form mirrors the server limits, submits through the protected record-write endpoints, shows a save confirmation
 * without ever rendering ciphertext, locks itself while the access grant is not active or the appointment is not
 * `InVisit`/`Completed`, clears the fields after a successful save and keeps the visit's history list in sync
 * (ADR-0005, ADR-0011).
 */
@Component({
  selector: 'app-diagnosis-prescription-form',
  imports: [ReactiveFormsModule],
  templateUrl: './diagnosis-prescription-form.html',
  styleUrl: './diagnosis-prescription-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagnosisPrescriptionForm {
  private readonly recordWriteService = inject(RecordWriteService);

  /** The appointment the verified access grant is scoped to. */
  readonly appointmentId = input.required<number>();

  /** The grant status the access-state endpoint derived: `Active`, `Ended`, `Expired`, or null when none exists. */
  readonly grantStatus = input<AccessGrantStatus | null>(null);

  /** The appointment status: only `InVisit` and the post-completion `Completed` window accept record writes. */
  readonly appointmentStatus = input<AppointmentStatus | null>(null);

  /** The history the parent already loaded, so the form starts in sync with the visit. */
  readonly initialDiagnoses = input<readonly DiagnosisHistoryItem[]>([]);

  /** Emits after a diagnosis was accepted by the server, so the parent can refresh its own list. */
  readonly diagnosisSaved = output<DiagnosisHistoryItem>();

  /** Emits after a prescription was accepted by the server, so the parent can refresh its own list. */
  readonly prescriptionSaved = output<PrescriptionHistoryItem>();

  readonly descriptionMaxLength = DIAGNOSIS_DESCRIPTION_MAX_LENGTH;
  readonly medicineNameMaxLength = MEDICINE_NAME_MAX_LENGTH;
  readonly dosageMaxLength = DOSAGE_MAX_LENGTH;
  readonly notesMaxLength = NOTES_MAX_LENGTH;

  readonly diagnosisForm = new FormGroup({
    description: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        notBlank,
        Validators.maxLength(DIAGNOSIS_DESCRIPTION_MAX_LENGTH),
      ],
    }),
  });

  readonly prescriptionForm = new FormGroup({
    medicineName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, notBlank, Validators.maxLength(MEDICINE_NAME_MAX_LENGTH)],
    }),
    dosage: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, notBlank, Validators.maxLength(DOSAGE_MAX_LENGTH)],
    }),
    notes: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(NOTES_MAX_LENGTH)],
    }),
  });

  /**
   * The history shown under the form: the parent's list filtered to the current appointment, so a parent that passes
   * the patient's full record history can never show an earlier visit under this heading.
   */
  readonly diagnoses = linkedSignal(() => {
    const appointmentId = this.appointmentId();

    return this.initialDiagnoses()
      .filter((diagnosis) => diagnosis.appointmentId === appointmentId)
      .map((diagnosis) => ({
        ...diagnosis,
        prescriptions: [...diagnosis.prescriptions],
      }));
  });

  /** The diagnosis the next prescription is attached to. */
  readonly selectedDiagnosisId = signal<string | null>(null);

  /**
   * The selection resolved against the current list. A parent that replaces `initialDiagnoses` can leave the raw id
   * pointing at a diagnosis that is no longer on screen; resolving here makes that selection unsavable.
   */
  readonly selectedDiagnosis = computed(() => {
    const selectedId = this.selectedDiagnosisId();

    return selectedId === null
      ? null
      : (this.diagnoses().find((diagnosis) => diagnosis.id === selectedId) ?? null);
  });

  protected readonly savingDiagnosis = signal(false);
  protected readonly savingPrescription = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly statusMessage = signal<string | null>(null);

  /** The browser-side mirror of the server rule; the server still re-checks the grant on every request. */
  readonly isWritable = computed(() =>
    isRecordWritable(this.grantStatus(), this.appointmentStatus()),
  );

  /** True while the visit is completed but the grant is still inside its 15-minute post-completion window. */
  readonly isPostCompletionWindow = computed(
    () => this.isWritable() && this.appointmentStatus() === 'Completed',
  );

  readonly canSavePrescription = computed(
    () => this.isWritable() && this.selectedDiagnosis() !== null,
  );

  constructor() {
    effect(() => {
      // Reset everything that belongs to one appointment when the parent swaps the appointment (route reuse).
      this.appointmentId();
      this.diagnosisForm.reset({ description: '' });
      this.prescriptionForm.reset({ medicineName: '', dosage: '', notes: '' });
      this.selectedDiagnosisId.set(null);
      this.errorMessage.set(null);
      this.statusMessage.set(null);
      this.savingDiagnosis.set(false);
      this.savingPrescription.set(false);
    });

    effect(() => {
      const writable = this.isWritable();

      if (writable && this.diagnosisForm.disabled) {
        this.diagnosisForm.enable({ emitEvent: false });
      } else if (!writable && this.diagnosisForm.enabled) {
        this.diagnosisForm.disable({ emitEvent: false });
      }
    });

    effect(() => {
      const enabled = this.canSavePrescription();

      if (enabled && this.prescriptionForm.disabled) {
        this.prescriptionForm.enable({ emitEvent: false });
      } else if (!enabled && this.prescriptionForm.enabled) {
        this.prescriptionForm.disable({ emitEvent: false });
      }
    });
  }

  get descriptionControl(): FormControl<string> {
    return this.diagnosisForm.controls.description;
  }

  get medicineNameControl(): FormControl<string> {
    return this.prescriptionForm.controls.medicineName;
  }

  get dosageControl(): FormControl<string> {
    return this.prescriptionForm.controls.dosage;
  }

  get notesControl(): FormControl<string> {
    return this.prescriptionForm.controls.notes;
  }

  /** Selects the diagnosis a prescription belongs to, either a just-saved one or one from the visit history. */
  selectDiagnosis(event: Event): void {
    const diagnosisId = (event.target as HTMLSelectElement).value;

    this.selectedDiagnosisId.set(diagnosisId.length > 0 ? diagnosisId : null);
  }

  saveDiagnosis(): void {
    if (!this.isWritable() || this.savingDiagnosis()) {
      return;
    }

    if (this.diagnosisForm.invalid) {
      this.diagnosisForm.markAllAsTouched();
      return;
    }

    const appointmentId = this.appointmentId();
    const description = this.descriptionControl.value.trim();

    this.savingDiagnosis.set(true);
    this.errorMessage.set(null);
    this.statusMessage.set(null);

    this.recordWriteService.createDiagnosis(appointmentId, { description }).subscribe({
      next: (response: CreateDiagnosisResponse) => {
        // A late response for a previous appointment must not touch the form that is on screen now.
        if (this.appointmentId() !== appointmentId) {
          return;
        }

        const saved: DiagnosisHistoryItem = {
          id: response.id,
          appointmentId: response.appointmentId,
          description,
          diagnosedAtUtc: response.diagnosedAtUtc,
          prescriptions: [],
        };

        // The history endpoints return the newest diagnosis first, so the local list uses the same order.
        this.diagnoses.update((diagnoses) => [saved, ...diagnoses]);
        this.selectedDiagnosisId.set(saved.id);
        this.diagnosisForm.reset({ description: '' });
        this.savingDiagnosis.set(false);
        this.statusMessage.set('Diagnosis saved.');
        this.diagnosisSaved.emit(saved);
      },
      error: () => {
        if (this.appointmentId() !== appointmentId) {
          return;
        }

        // The text stays in the field so a transient failure never costs the doctor what was typed.
        this.savingDiagnosis.set(false);
        this.errorMessage.set(
          'The diagnosis could not be saved. Check that the visit is still open and try again.',
        );
      },
    });
  }

  savePrescription(): void {
    const diagnosis = this.selectedDiagnosis();

    if (!this.isWritable() || diagnosis === null || this.savingPrescription()) {
      return;
    }

    const diagnosisId = diagnosis.id;
    const appointmentId = this.appointmentId();

    if (this.prescriptionForm.invalid) {
      this.prescriptionForm.markAllAsTouched();
      return;
    }

    const medicineName = this.medicineNameControl.value.trim();
    const dosage = this.dosageControl.value.trim();
    const notes = this.notesControl.value.trim();
    const savedNotes = notes.length > 0 ? notes : null;

    this.savingPrescription.set(true);
    this.errorMessage.set(null);
    this.statusMessage.set(null);

    this.recordWriteService
      .createPrescription(diagnosisId, { medicineName, dosage, notes: savedNotes })
      .subscribe({
        next: (response: CreatePrescriptionResponse) => {
          // A late response for a previous appointment must not clear what the doctor typed for the current one.
          if (this.appointmentId() !== appointmentId) {
            return;
          }

          const saved: PrescriptionHistoryItem = {
            id: response.id,
            medicineName,
            dosage,
            notes: savedNotes,
          };

          this.diagnoses.update((diagnoses) =>
            diagnoses.map((diagnosis) =>
              diagnosis.id === diagnosisId
                ? { ...diagnosis, prescriptions: [...diagnosis.prescriptions, saved] }
                : diagnosis,
            ),
          );
          this.prescriptionForm.reset({ medicineName: '', dosage: '', notes: '' });
          this.savingPrescription.set(false);
          this.statusMessage.set('Prescription saved.');
          this.prescriptionSaved.emit(saved);
        },
        error: () => {
          if (this.appointmentId() !== appointmentId) {
            return;
          }

          this.savingPrescription.set(false);
          this.errorMessage.set(
            'The prescription could not be saved. Check that the visit is still open and try again.',
          );
        },
      });
  }
}
