import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormGroup } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../services/auth.service';
import { CandidatService } from '../services/candidat.service';
import { FichierCandidat } from '../models/profil.model';
import { DemandeMiseEnRelationContextService } from '../services/demande-mise-en-relation-context.service';
import { environment } from '../../environments/environment';

@Component({
	selector: 'app-demande-mise-en-relation',
	standalone: true,
	imports: [
		CommonModule,
		ReactiveFormsModule,
		RouterLink
	],
	templateUrl: './demande-mise-en-relation.html',
	styleUrl: './demande-mise-en-relation.scss',
})
export class DemandeMiseEnRelation implements OnInit {

	private readonly apiUrl = environment.apiUrl;

	demandeForm!: FormGroup;
	isSubmitting = false;
	errorMessage: string | null = null;
	brouillonSaved = false;
	showFelicitations = false;
	demandeEnvoyee = false;
	demandeExistanteStatut: string | null = null;

	@ViewChild('confirmationTitle') confirmationTitle?: ElementRef<HTMLElement>;

	titreSujet: string = '';
	idPropositionThese: number | null = null;
	demandeId: number | null = null;

	// Documents joints à cette demande (ticket 196)
	cv: FichierCandidat | null = null;
	pieces: FichierCandidat[] = [];
	cvSelectionne = true;
	piecesSelectionnees = new Set<number>();
	nouveauDocument: File | null = null;
	documentErreur: string | null = null;
	isLoadingDocuments = true;
	private objectUrls: string[] = [];

	constructor(
		private fb: FormBuilder,
		private titleService: Title,
		private router: Router,
		private http: HttpClient,
		private authService: AuthService,
		private candidatService: CandidatService,
		private contextService: DemandeMiseEnRelationContextService
	) {
		this.demandeForm = this.fb.group({
			motivations: ['', [Validators.required, Validators.maxLength(3500)]],
			rgpdConsent: [false, Validators.requiredTrue],
		});
	}

	ngOnInit(): void {
		this.titleService.setTitle('Demande de mise en relation — Doctorat.gouv.fr');

		const ctx = this.contextService.getContext();
		if (!ctx.id || ctx.id === 0) {
			this.router.navigate(['/search']);
			return;
		}

		this.idPropositionThese = ctx.id;
		this.titreSujet = ctx.titre || 'Sujet non renseigné';
		this.showFelicitations = this.contextService.consommerFelicitations();

		if (!this.authService.isLoggedIn()) {
			this.router.navigate(['/connexion'], { queryParams: { returnUrl: '/demande-mise-en-relation' } });
			return;
		}

		this.chargerDocuments();
		this.chargerDemandeExistante();
	}

	get prenom(): string {
		return this.authService.currentUser()?.prenom ?? '';
	}

	get motivationsLength(): number {
		return this.demandeForm.get('motivations')?.value?.length || 0;
	}

	get formulaireDesactive(): boolean {
		return this.demandeExistanteStatut != null;
	}

	libelleStatutDemande(): string {
		switch (this.demandeExistanteStatut) {
			case 'BROUILLON':
				return 'Une demande de mise en relation existe déjà pour ce sujet.';
			case 'CREE':
				return 'Une demande de mise en relation avec le directeur de thèse a déjà été envoyée pour ce sujet.';
			case 'ACCEPTEE':
				return 'Une demande de mise en relation est déjà en cours pour ce sujet.';
			case 'REFUSEE':
				return 'Une demande a déjà été refusée pour ce sujet.';
			default:
				return 'Une demande existe déjà pour ce sujet.';
		}
	}

	/** Charge les documents du profil (tout sélectionné par défaut). */
	chargerDocuments(): void {
		this.candidatService.getProfil().subscribe({
			next: (profil) => {
				this.cv = profil.cv ?? null;
				this.pieces = profil.pieces ?? [];
				this.cvSelectionne = !!this.cv;
				this.piecesSelectionnees = new Set(this.pieces.map((_, i) => i));
				this.isLoadingDocuments = false;
			},
			error: () => {
				this.isLoadingDocuments = false;
			}
		});
	}

	formatTaille(bytes: number | null | undefined): string {
		if (!bytes) return '0 o';
		if (bytes < 1024) return `${bytes} o`;
		if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
	}

	basculerCv(): void {
		if (this.cvSelectionne) {
			this.cvSelectionne = false;
			this.documentErreur = null;
		} else if (this.nbDocumentsSelectionnes >= 2) {
			this.documentErreur = 'Vous pouvez joindre au maximum 2 documents à cette demande.';
		} else {
			this.cvSelectionne = true;
			this.documentErreur = null;
		}
	}

	basculerPiece(index: number): void {
		if (this.piecesSelectionnees.has(index)) {
			this.piecesSelectionnees.delete(index);
			this.documentErreur = null;
			return;
		}
		if (this.nbDocumentsSelectionnes >= 2) {
			this.documentErreur = 'Vous pouvez joindre au maximum 2 documents à cette demande.';
			return;
		}
		this.piecesSelectionnees.add(index);
		this.documentErreur = null;
	}

	private ouvrirBlob(blob: Blob): void {
		const url = URL.createObjectURL(blob);
		this.objectUrls.push(url);
		window.open(url, '_blank', 'noopener');
	}

	ouvrirCv(): void {
		this.candidatService.telechargerCv().subscribe({ next: (blob) => this.ouvrirBlob(blob) });
	}

	ouvrirPiece(index: number): void {
		this.candidatService.telechargerPiece(index).subscribe({ next: (blob) => this.ouvrirBlob(blob) });
	}

	onNouveauDocument(event: Event): void {
		const input = event.target as HTMLInputElement;
		const fichier = input.files?.[0] ?? null;
		this.documentErreur = null;
		this.nouveauDocument = null;
		if (!fichier) return;
		if (this.nbDocumentsSelectionnes >= 2) {
			this.documentErreur = 'Vous pouvez joindre au maximum 2 documents à cette demande.';
			input.value = '';
			return;
		}
		if (fichier.type !== 'application/pdf' && !fichier.name.toLowerCase().endsWith('.pdf')) {
			this.documentErreur = 'Le document doit être au format PDF.';
			input.value = '';
			return;
		}
		if (fichier.size > 5 * 1024 * 1024) {
			this.documentErreur = 'Le document ne doit pas dépasser 5 Mo.';
			input.value = '';
			return;
		}
		this.nouveauDocument = fichier;
	}

	retirerNouveauDocument(): void {
		this.nouveauDocument = null;
		this.documentErreur = null;
	}

	get nbDocumentsSelectionnes(): number {
		return (this.cvSelectionne && this.cv ? 1 : 0)
			+ this.piecesSelectionnees.size
			+ (this.nouveauDocument ? 1 : 0);
	}

	private construireFormData(motivations: string, rgpdConsent: boolean): FormData {
		const demande = {
			idPropositionThese: this.idPropositionThese,
			motivations,
			rgpdConsent,
			cvSelectionne: this.cvSelectionne,
			piecesSelectionnees: Array.from(this.piecesSelectionnees),
		};
		const formData = new FormData();
		formData.append('demande', new Blob([JSON.stringify(demande)], { type: 'application/json' }));
		if (this.nouveauDocument) {
			formData.append('documents', this.nouveauDocument, this.nouveauDocument.name);
		}
		return formData;
	}

	onSubmit(): void {
		if (this.isSubmitting || this.formulaireDesactive) return;

		this.demandeForm.markAllAsTouched();

		if (!this.demandeForm.valid) {
			return;
		}

		this.isSubmitting = true;
		this.errorMessage = null;

		const formData = this.construireFormData(
			this.demandeForm.value.motivations,
			this.demandeForm.value.rgpdConsent);

		this.http.post(`${this.apiUrl}/candidat/demande-mise-en-relation`, formData)
			.subscribe({
				next: () => {
					this.isSubmitting = false;
					this.contextService.clear();
					this.afficherConfirmation();
				},
				error: (err) => {
					this.isSubmitting = false;
					this.errorMessage = err.error?.message || 'Une erreur est survenue. Veuillez réessayer.';
				}
			});
	}

	/**
	 * Affiche l'écran de confirmation à la place du formulaire, met à jour
	 * le titre de l'onglet et déplace le focus sur le titre (accessibilité).
	 */
	private afficherConfirmation(): void {
		this.demandeEnvoyee = true;
		this.titleService.setTitle('Demande envoyée — Doctorat.gouv.fr');
		setTimeout(() => this.confirmationTitle?.nativeElement.focus());
	}

	saveBrouillon(): void {
		if (this.isSubmitting || this.formulaireDesactive) return;

		this.isSubmitting = true;
		this.errorMessage = null;

		const formData = this.construireFormData(
			this.demandeForm.value.motivations || '',
			this.demandeForm.value.rgpdConsent || false);

		this.http.post<{ message: string; id: number }>(
				`${this.apiUrl}/candidat/demande-mise-en-relation/brouillon`, formData)
			.subscribe({
				next: (res) => {
					this.isSubmitting = false;
					this.demandeId = res.id;
					this.brouillonSaved = true;
					setTimeout(() => {
						this.brouillonSaved = false;
					}, 3000);
				},
				error: (err) => {
					this.isSubmitting = false;
					this.errorMessage = err.error?.message || 'Erreur lors de la sauvegarde du brouillon.';
				}
			});
	}

	private chargerDemandeExistante(): void {
		if (!this.authService.isLoggedIn()) {
			return;
		}
		if (this.idPropositionThese == null || this.idPropositionThese === 0) {
			return;
		}
		this.http.get<{ success: boolean; id?: number; motivations?: string; rgpdConsent?: boolean; statut?: string }>(
				`${this.apiUrl}/candidat/demande-mise-en-relation`, {
					params: { propositionTheseId: String(this.idPropositionThese) }
				})
			.subscribe({
				next: (res) => {
					if (res.success) {
						if (res.id != null) {
							this.demandeId = res.id;
						}
						this.demandeExistanteStatut = res.statut ?? null;
						if (res.motivations != null) {
							this.demandeForm.patchValue({
								motivations: res.motivations,
								rgpdConsent: res.rgpdConsent ?? false,
							});
						}
						if (this.formulaireDesactive) {
							this.demandeForm.get('motivations')?.disable();
							this.demandeForm.get('rgpdConsent')?.disable();
						} else {
							this.demandeForm.get('motivations')?.enable();
							this.demandeForm.get('rgpdConsent')?.enable();
						}
					}
				},
				error: () => {
					// pas de demande existante, on reste sur le formulaire vide
				}
			});
	}
}
