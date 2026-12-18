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
	/** Remplacements par emplacement ("cv", "piece_<index>"), propres à cette demande. */
	remplacements = new Map<string, File>();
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

	/** Nom affiché pour un emplacement : remplacement ou document du profil. */
	nomDocument(emplacement: string, profilNom: string | null): string {
		const remplacement = this.remplacements.get(emplacement);
		return remplacement ? remplacement.name : (profilNom || '');
	}

	remplacerCv(event: Event): void {
		const fichier = this.extraireFichier(event, 'cv');
		if (fichier) this.remplacements.set('cv', fichier);
	}

	remplacerPiece(index: number, event: Event): void {
		const fichier = this.extraireFichier(event, 'piece_' + index);
		if (fichier) this.remplacements.set('piece_' + index, fichier);
	}

	private extraireFichier(event: Event, emplacement: string): File | null {
		const input = event.target as HTMLInputElement;
		const fichier = input.files?.[0] ?? null;
		this.documentErreur = null;
		if (!fichier) return null;
		if (fichier.type !== 'application/pdf' && !fichier.name.toLowerCase().endsWith('.pdf')) {
			this.documentErreur = 'Le document doit être au format PDF.';
			input.value = '';
			return null;
		}
		if (fichier.size > 5 * 1024 * 1024) {
			this.documentErreur = 'Le document ne doit pas dépasser 5 Mo.';
			input.value = '';
			return null;
		}
		return fichier;
	}

	retirerRemplacement(emplacement: string): void {
		this.remplacements.delete(emplacement);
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
		if (this.nbDocumentsAffiches >= 2) {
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

	get nbDocumentsAffiches(): number {
		return (this.cv ? 1 : 0) + this.pieces.length;
	}

	private construireFormData(motivations: string, rgpdConsent: boolean): FormData {
		const demande = {
			idPropositionThese: this.idPropositionThese,
			motivations,
			rgpdConsent,
		};
		const formData = new FormData();
		// Doit être un champ de formulaire texte (et non un Blob) : avec un Blob,
		// le navigateur envoie une pièce jointe et Spring la convertit en MultipartFile,
		// ce qui fait échouer le @RequestParam("demande") String du contrôleur.
		formData.append('demande', JSON.stringify(demande));
		// Remplacements : le nom de la pièce du FormData porte l'emplacement
		// ("cv", "piece_<index>") ; le back sait où les replacer.
		for (const [emplacement, fichier] of this.remplacements) {
			formData.append('documents', fichier, emplacement);
		}
		if (this.nouveauDocument) {
			formData.append('documents', this.nouveauDocument, 'document');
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
					this.errorMessage = err.error?.message || err.error?.error || 'Une erreur est survenue. Veuillez réessayer.';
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
					this.errorMessage = err.error?.message || err.error?.error || 'Erreur lors de la sauvegarde du brouillon.';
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
