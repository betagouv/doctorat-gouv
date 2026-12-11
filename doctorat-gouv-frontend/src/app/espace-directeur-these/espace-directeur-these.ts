import { Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormsModule, FormGroup, FormBuilder, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { DirecteurTheseService, ChangementMotDePasseRequest } from '../services/directeur-these.service';
import { AuthService } from '../services/auth.service';
import { FilterService } from '../services/filter.service';
import { ProfilDtResponse, ProfilDtUpdateRequest } from '../models/profil.model';
import { AxeDeRecherche, FrequenceNotification } from '../models/profil.model';
import { PhotoSrcDirective } from '../directives/photo-src.directive';

@Component({
  selector: 'app-espace-directeur-these',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, RouterModule, PhotoSrcDirective],
  templateUrl: './espace-directeur-these.html',
  styleUrl: './espace-directeur-these.scss',
})
export class EspaceDirecteurThese implements OnInit {

  profil: ProfilDtResponse | null = null;
  profilForm: FormGroup;
  motDePasseForm: FormGroup;
  axesForm: FormGroup;
  isEditing = false;
  isSaving = false;
  isEditingAxes = false;
  isSavingAxes = false;
  successMessage: string | null = null;
  errorMessage: string | null = null;

  activeTab: 'profil' | 'axes' | 'parametres' | 'notifications' = 'profil';

  // Flag pour basculer vers l'alignement recommandé (voir docs/ihm/alignement-horizontal.md).
  // Par défaut false : affichage actuel conservé.
  alignementRecommande = true;

  /** true = liste déroulante multi-sélection (comme la recherche), false = cases à cocher. */
  affichageSelectMultiple = true;
  /** Ouverture/fermeture de la liste déroulante des domaines. */
  domainesOpen = false;
  @ViewChild('domainesDropdown') domainesDropdown?: ElementRef<HTMLElement>;

  /** Ferme la liste quand on clique à l'extérieur ou avec Échap. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.domainesOpen) return;
    if (this.domainesDropdown && !this.domainesDropdown.nativeElement.contains(event.target as Node)) {
      this.domainesOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.domainesOpen = false;
  }

  /**
   * Domaines d'accréditation proposés en multi-sélection.
   * Chargés depuis le référentiel du backend (GET /api/filters/all) pour rester
   * alignés avec les libellés issus de la complétion ADUM/Amethis du profil.
   */
  domainesScientifiques: string[] = [];

  etablissements: string[] = [];
  filteredEtablissements: string[] = [];
  showEtabSuggestions = false;

  laboratoires: string[] = [];
  filteredLaboratoires: string[] = [];
  showLaboSuggestions = false;

  ecolesDoctorales: string[] = [];
  filteredEcolesDoctorales: string[] = [];
  showEcoleSuggestions = false;

  newMotCle = '';
  motsCles: string[] = [];

  descriptionAxes = '';
  axes: AxeDeRecherche[] = [];
  /** Mode « ajouter un axe » : seuls les axes marqués `nouveau` restent éditables. */
  modeAjoutAxe = false;

  showCurrentPassword = false;
  showNewPassword = false;
  showConfirmPassword = false;
  isSavingPassword = false;
  passwordSuccessMessage: string | null = null;
  passwordErrorMessage: string | null = null;

  frequenceNotification: FrequenceNotification = 'JOURNALIERE';
  isLoadingNotifications = false;
  isSavingNotifications = false;
  notifSuccessMessage: string | null = null;
  notifErrorMessage: string | null = null;

  isSavingPhoto = false;
  photoError: string | null = null;

  private static readonly PHOTO_MAX_SIZE = 2_097_152; // 2 Mo
  private static readonly PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

  readonly defaultAvatar = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" fill="%23DDDDDD"><rect width="100" height="100" rx="50"/><text x="50" y="55" text-anchor="middle" fill="%23999" font-size="40" font-family="Arial">?</text></svg>'
  );

  constructor(
    private fb: FormBuilder,
    private directeurService: DirecteurTheseService,
    private authService: AuthService,
    private filterService: FilterService,
    private titleService: Title,
  ) {
    this.profilForm = this.fb.group({
      civilite: [''],
      nom: [{ value: '', disabled: true }, [Validators.required, Validators.maxLength(100)]],
      prenom: [{ value: '', disabled: true }, [Validators.required, Validators.maxLength(100)]],
      email: [{ value: '', disabled: true }, [Validators.required, Validators.email]],
      orcid: [{ value: '', disabled: true }, [Validators.maxLength(30)]],
      etablissement: ['', [Validators.required, Validators.maxLength(255)]],
      laboratoire: ['', [Validators.required, Validators.maxLength(255)]],
      ecoleDoctorale: ['', [Validators.required, Validators.maxLength(255)]],
      employeur: ['', [Validators.maxLength(255)]],
      titre: [''],
      precisionTitre: ['', [Validators.maxLength(255)]],
      habilitationRecherche: [''],
      domaineScientifique: [[], [Validators.required]],
      expertiseMots: ['', [Validators.required]],
    });

    this.motDePasseForm = this.fb.group({
      motDePasseActuel: ['', [Validators.required]],
      nouveauMotDePasse: ['', [Validators.required, Validators.minLength(12)]],
      confirmationMotDePasse: ['', [Validators.required]],
    });

    this.axesForm = this.fb.group({
      descriptionAxes: ['', [Validators.maxLength(2000)]],
    });
  }

  ngOnInit(): void {
    this.titleService.setTitle('Espace directeur de thèse — Doctorat.gouv.fr');
    this.loadProfil();
    this.loadReferentiels();
    this.loadNotifications();
  }

  get prenom(): string {
    return this.profil?.prenom ?? '';
  }

  get nom(): string {
    return this.profil?.nom ?? '';
  }

  /** Titres proposés selon la civilité choisie (masculin par défaut). */
  get titresDisponibles(): string[] {
    const civilite = this.profilForm.get('civilite')?.value;
    const feminin = civilite === 'Madame';
    const base = feminin
      ? ['Docteure', 'Habilitée à diriger des recherches', 'Maîtresse de conférences', 'Chargée de recherche', 'Professeure des Universités', 'Directrice de recherche']
      : ['Docteur', 'Habilité à diriger des recherches', 'Maître de conférences', 'Chargé de recherche', 'Professeur des Universités', 'Directeur de recherche'];
    const titres = [...base, 'Autre'];
    // Préserve l'affichage d'une valeur historique non présente dans la nouvelle liste (pas de casse de l'existant).
    const courant = (this.profilForm.get('titre')?.value ?? '').trim();
    if (courant && !titres.includes(courant)) {
      titres.push(courant);
    }
    return titres;
  }

  get fullName(): string {
    return `${this.prenom} ${this.nom}`;
  }

  /**
   * Vrai si le compte est rattaché à Projets Recherche Connect (sourceAuth du compte).
   * Un tel compte n'a pas de mot de passe local exploitable : le changement est géré par PRC.
   */
  get estComptePrc(): boolean {
    return this.authService.currentUser()?.sourceAuth === 'PROJETS_RECHERCHE_CONNECT';
  }

  get photoUrl(): string {
    return this.profil?.photoUrl ?? this.defaultAvatar;
  }

  loadProfil(): void {
    this.directeurService.getProfil().subscribe({
      next: (data) => {
        this.profil = data;
        this.populateForm(data);
        this.ajouterDomainesEnregistres();
      },
      error: () => {
        this.errorMessage = 'Erreur lors du chargement du profil.';
      }
    });
  }

  switchTab(tab: 'profil' | 'axes' | 'parametres' | 'notifications'): void {
    this.activeTab = tab;
    this.successMessage = null;
    this.errorMessage = null;
    this.passwordSuccessMessage = null;
    this.passwordErrorMessage = null;
    this.notifSuccessMessage = null;
    this.notifErrorMessage = null;
    if (tab === 'notifications') {
      this.loadNotifications();
    }
  }

  loadNotifications(): void {
    this.isLoadingNotifications = true;
    this.notifErrorMessage = null;
    this.directeurService.getNotifications().subscribe({
      next: (data) => {
        this.frequenceNotification = data.frequence ?? 'JOURNALIERE';
        this.isLoadingNotifications = false;
      },
      error: () => {
        this.isLoadingNotifications = false;
        this.notifErrorMessage = 'Erreur lors du chargement des préférences.';
      }
    });
  }

  saveNotifications(): void {
    this.isSavingNotifications = true;
    this.notifSuccessMessage = null;
    this.notifErrorMessage = null;
    this.directeurService.updateNotifications({ frequence: this.frequenceNotification }).subscribe({
      next: (data) => {
        this.frequenceNotification = data.frequence;
        this.isSavingNotifications = false;
        this.notifSuccessMessage = 'Préférences enregistrées avec succès.';
      },
      error: () => {
        this.isSavingNotifications = false;
        this.notifErrorMessage = 'Une erreur est survenue. Veuillez réessayer.';
      }
    });
  }

  startEdit(): void {
    if (this.profil) {
      this.populateForm(this.profil);
    }
    this.isEditing = true;
    this.successMessage = null;
    this.errorMessage = null;
  }

  cancelEdit(): void {
    this.isEditing = false;
    this.errorMessage = null;
    if (this.profil) {
      this.populateForm(this.profil);
    }
  }

  saveProfil(): void {
    if (this.profilForm.invalid) {
      this.profilForm.markAllAsTouched();
      this.successMessage = null;
      this.errorMessage = 'Veuillez compléter les champs obligatoires signalés en rouge pour enregistrer.';
      setTimeout(() => {
        document.querySelector('.ed-main .fr-alert--error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      return;
    }

    this.isSaving = true;
    this.errorMessage = null;

    const request: ProfilDtUpdateRequest = {
      civilite: this.profilForm.value.civilite,
      nom: this.profilForm.getRawValue().nom,
      prenom: this.profilForm.getRawValue().prenom,
      email: this.profilForm.getRawValue().email,
      competences: this.profil?.competences ?? [],
      orcid: this.profilForm.getRawValue().orcid || null,
      etablissement: this.profilForm.getRawValue().etablissement,
      laboratoire: this.profilForm.getRawValue().laboratoire,
      ecoleDoctorale: this.profilForm.getRawValue().ecoleDoctorale || null,
      employeur: this.profilForm.value.employeur || null,
      titre: this.profilForm.value.titre || null,
      precisionTitre: this.profilForm.value.precisionTitre || null,
      habilitationRecherche: this.profilForm.value.habilitationRecherche || null,
      domaineScientifique: this.profilForm.value.domaineScientifique ?? [],
      expertiseMots: this.profilForm.value.expertiseMots || null,
      motsCles: this.motsCles,
      descriptionAxes: this.profil?.descriptionAxes ?? null,
      axes: (this.profil?.axes ?? []).map(a => ({titre: a.titre, precisions: a.precisions, contactable: a.contactable, externalId: a.externalId ?? null})),
    };

    const emailDemande = request.email;
    this.directeurService.updateProfil(request).subscribe({
      next: (data) => {
        this.profil = data;
        this.isEditing = false;
        this.isSaving = false;
        if (emailDemande && data.email && emailDemande.trim().toLowerCase() !== data.email.trim().toLowerCase()) {
          this.successMessage = "Un e-mail de confirmation a été envoyé à votre nouvelle adresse. Votre e-mail actuel reste actif jusqu'à validation du lien reçu.";
        } else {
          this.successMessage = 'Profil mis à jour avec succès.';
        }
      },
      error: () => {
        this.isSaving = false;
        this.errorMessage = 'Une erreur est survenue. Veuillez réessayer.';
      }
    });
  }

  startEditAxes(): void {
    if (this.profil) {
      this.descriptionAxes = this.profil.descriptionAxes ?? '';
      this.axes = this.profil.axes ? this.profil.axes.map(a => ({...a})) : [];
      this.axesForm.patchValue({ descriptionAxes: this.descriptionAxes });
    }
    this.isEditingAxes = true;
    this.modeAjoutAxe = false;
    this.successMessage = null;
    this.errorMessage = null;
  }

  /**
   * Depuis la vue lecture : ouvre l'édition et ajoute immédiatement un axe vierge,
   * pour que l'intention « ajouter un axe » soit explicite sans passer par « Modifier ».
   * Seul cet axe est éditables : les axes existants restent en lecture seule.
   */
  startEditAxesAndAdd(): void {
    this.startEditAxes();
    this.modeAjoutAxe = true;
    this.addAxe();
  }

  /** Un axe est éditable en mode modification, ou s'il vient d'être ajouté. */
  estModifiable(axe: AxeDeRecherche): boolean {
    return !this.modeAjoutAxe || axe.nouveau === true;
  }

  cancelEditAxes(): void {
    this.isEditingAxes = false;
    this.modeAjoutAxe = false;
    this.errorMessage = null;
    if (this.profil) {
      this.descriptionAxes = this.profil.descriptionAxes ?? '';
      this.axes = this.profil.axes ? this.profil.axes.map(a => ({...a})) : [];
      this.axesForm.patchValue({ descriptionAxes: this.descriptionAxes });
    }
  }

  saveAxes(): void {
    const invalidAxe = this.axes.some(a => !a.titre?.trim() || !a.precisions?.trim());
    if (invalidAxe) {
      this.errorMessage = 'Chaque axe de recherche doit avoir un titre et des précisions.';
      return;
    }
    if (!this.profil) {
      this.errorMessage = 'Profil introuvable. Veuillez recharger la page.';
      return;
    }

    this.isSavingAxes = true;
    this.errorMessage = null;
    this.ensureAxesExternalIds();

    const p = this.profil;
    const request: ProfilDtUpdateRequest = {
      civilite: p.civilite,
      nom: p.nom,
      prenom: p.prenom,
      email: p.email,
      competences: p.competences ?? [],
      orcid: p.orcid,
      etablissement: p.etablissement,
      laboratoire: p.laboratoire,
      ecoleDoctorale: p.ecoleDoctorale,
      employeur: p.employeur,
      titre: p.titre,
      precisionTitre: p.precisionTitre,
      habilitationRecherche: p.habilitationRecherche,
      domaineScientifique: Array.isArray(p.domaineScientifique)
        ? [...p.domaineScientifique]
        : (p.domaineScientifique ? [p.domaineScientifique] : []),
      expertiseMots: p.expertiseMots,
      motsCles: p.motsCles ?? [],
      descriptionAxes: (this.axesForm.value.descriptionAxes ?? '').trim() || null,
      axes: this.axes.map(a => ({titre: a.titre.trim(), precisions: a.precisions.trim(), contactable: a.contactable, externalId: a.externalId ?? null})),
    };

    this.directeurService.updateProfil(request).subscribe({
      next: (data) => {
        this.profil = data;
        this.descriptionAxes = data.descriptionAxes ?? '';
        this.axes = data.axes ? data.axes.map(a => ({...a})) : [];
        this.axesForm.patchValue({ descriptionAxes: this.descriptionAxes });
        this.isEditingAxes = false;
        this.modeAjoutAxe = false;
        this.isSavingAxes = false;
        this.successMessage = 'Axes de recherche mis à jour avec succès.';
      },
      error: () => {
        this.isSavingAxes = false;
        this.errorMessage = 'Une erreur est survenue. Veuillez réessayer.';
      }
    });
  }

  addAxe(): void {
    this.axes.push({ titre: '', precisions: '', contactable: false, externalId: this.newAxeExternalId(), nouveau: true });
  }

  removeAxe(index: number): void {
    this.axes.splice(index, 1);
  }

  toggleAxeContactable(index: number): void {
    this.axes[index].contactable = !this.axes[index].contactable;
  }

  /** Identifiant stable par axe : 1 axe contactable = 1 offre d'accompagnement. */
  private newAxeExternalId(): string {
    const c = crypto as Crypto & { randomUUID?: () => string };
    if (c && typeof c.randomUUID === 'function') {
      return c.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
      const r = (Math.random() * 16) | 0;
      return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  private ensureAxesExternalIds(): void {
    for (const axe of this.axes) {
      if (!axe.externalId) {
        axe.externalId = this.newAxeExternalId();
      }
    }
  }

  changerMotDePasse(): void {
    if (this.motDePasseForm.invalid) {
      this.motDePasseForm.markAllAsTouched();
      return;
    }

    const formValue = this.motDePasseForm.value;
    if (formValue.nouveauMotDePasse !== formValue.confirmationMotDePasse) {
      this.passwordErrorMessage = 'Les mots de passe ne correspondent pas.';
      return;
    }

    this.isSavingPassword = true;
    this.passwordErrorMessage = null;
    this.passwordSuccessMessage = null;

    const request: ChangementMotDePasseRequest = {
      motDePasseActuel: formValue.motDePasseActuel,
      nouveauMotDePasse: formValue.nouveauMotDePasse,
      confirmationMotDePasse: formValue.confirmationMotDePasse,
    };

    this.directeurService.changerMotDePasse(request).subscribe({
      next: () => {
        this.isSavingPassword = false;
        this.passwordSuccessMessage = 'Mot de passe modifié avec succès.';
        this.motDePasseForm.reset();
      },
      error: (err) => {
        this.isSavingPassword = false;
        this.passwordErrorMessage = err.error?.message || 'Une erreur est survenue. Veuillez réessayer.';
      }
    });
  }

  toggleCurrentPassword(): void {
    this.showCurrentPassword = !this.showCurrentPassword;
  }

  toggleNewPassword(): void {
    this.showNewPassword = !this.showNewPassword;
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  onPhotoEdit(): void {
    const input = document.getElementById('photo-input') as HTMLInputElement | null;
    input?.click();
  }

  onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const fichier = input.files?.[0];
    input.value = '';
    if (!fichier) {
      return;
    }
    if (!EspaceDirecteurThese.PHOTO_TYPES.includes(fichier.type)) {
      this.photoError = 'Seul un fichier JPEG, PNG ou WebP est accepté.';
      return;
    }
    if (fichier.size > EspaceDirecteurThese.PHOTO_MAX_SIZE) {
      this.photoError = 'La taille du fichier est trop importante (2 Mo maximum).';
      return;
    }
    this.isSavingPhoto = true;
    this.photoError = null;
    this.directeurService.remplacerPhoto(fichier).subscribe({
      next: (data) => {
        this.profil = data;
        this.isSavingPhoto = false;
      },
      error: (err) => {
        this.isSavingPhoto = false;
        this.photoError = err.error?.message || 'Erreur lors de la mise à jour de la photo.';
      }
    });
  }

  onPhotoError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img.dataset['fallback']) return;
    img.dataset['fallback'] = '1';
    img.src = this.defaultAvatar;
  }

  private populateForm(data: ProfilDtResponse): void {
    this.profilForm.patchValue({
      civilite: data.civilite ?? '',
      nom: data.nom,
      prenom: data.prenom,
      email: data.email,
      orcid: data.orcid ?? '',
      etablissement: data.etablissement ?? '',
      laboratoire: data.laboratoire ?? '',
      ecoleDoctorale: data.ecoleDoctorale ?? '',
      employeur: data.employeur ?? '',
      titre: data.titre ?? '',
      precisionTitre: data.precisionTitre ?? '',
      habilitationRecherche: data.habilitationRecherche ?? '',
      domaineScientifique: Array.isArray(data.domaineScientifique)
        ? [...data.domaineScientifique]
        : (data.domaineScientifique ? [data.domaineScientifique] : []),
      expertiseMots: data.expertiseMots ?? '',
    });
    this.motsCles = data.motsCles ? [...data.motsCles] : [];
    this.descriptionAxes = data.descriptionAxes ?? '';
    this.axes = data.axes ? data.axes.map(a => ({...a})) : [];
    this.axesForm.patchValue({ descriptionAxes: data.descriptionAxes ?? '' });
  }

  private loadReferentiels(): void {
    this.filterService.getAllOptions().subscribe({
      next: (options) => {
        this.etablissements = (options.ecole ?? []).filter(e => !!e && e.trim().length > 0);
        this.laboratoires = (options.laboratoire ?? []).filter(l => !!l && l.trim().length > 0);
        this.ecolesDoctorales = (options.ecole ?? []).filter(e => !!e && e.trim().length > 0);
        this.domainesScientifiques = (options.discipline ?? []).filter(e => !!e && e.trim().length > 0);
        this.ajouterDomainesEnregistres();
      },
    });
  }

  /** Préserve les domaines déjà enregistrés pour qu'ils restent visibles/désélectionnables. */
  private ajouterDomainesEnregistres(): void {
    for (const domaine of this.profil?.domaineScientifique ?? []) {
      if (domaine && !this.domainesScientifiques.includes(domaine)) {
        this.domainesScientifiques.push(domaine);
      }
    }
  }

  filterEtablissements(): void {
    const value = (this.profilForm.get('etablissement')?.value ?? '').toLowerCase().trim();
    this.filteredEtablissements = value
      ? this.etablissements.filter(e => e.toLowerCase().includes(value)).slice(0, 8)
      : [];
    this.showEtabSuggestions = this.filteredEtablissements.length > 0;
  }

  selectEtablissement(etablissement: string): void {
    this.profilForm.get('etablissement')?.setValue(etablissement);
    this.profilForm.get('etablissement')?.markAsTouched();
    this.showEtabSuggestions = false;
  }

  hideEtabSuggestions(): void {
    setTimeout(() => { this.showEtabSuggestions = false; }, 150);
  }

  filterLaboratoires(): void {
    const value = (this.profilForm.get('laboratoire')?.value ?? '').toLowerCase().trim();
    this.filteredLaboratoires = value
      ? this.laboratoires.filter(l => l.toLowerCase().includes(value)).slice(0, 8)
      : [];
    this.showLaboSuggestions = this.filteredLaboratoires.length > 0;
  }

  selectLaboratoire(laboratoire: string): void {
    this.profilForm.get('laboratoire')?.setValue(laboratoire);
    this.profilForm.get('laboratoire')?.markAsTouched();
    this.showLaboSuggestions = false;
  }

  hideLaboSuggestions(): void {
    setTimeout(() => { this.showLaboSuggestions = false; }, 150);
  }

  filterEcolesDoctorales(): void {
    const value = (this.profilForm.get('ecoleDoctorale')?.value ?? '').toLowerCase().trim();
    this.filteredEcolesDoctorales = value
      ? this.ecolesDoctorales.filter(e => e.toLowerCase().includes(value)).slice(0, 8)
      : [];
    this.showEcoleSuggestions = this.filteredEcolesDoctorales.length > 0;
  }

  selectEcoleDoctorale(ecole: string): void {
    this.profilForm.get('ecoleDoctorale')?.setValue(ecole);
    this.profilForm.get('ecoleDoctorale')?.markAsTouched();
    this.showEcoleSuggestions = false;
  }

  hideEcoleSuggestions(): void {
    setTimeout(() => { this.showEcoleSuggestions = false; }, 150);
  }

  /** Multi-sélection des domaines scientifiques (ticket 108). */
  estDomaineSelectionne(domaine: string): boolean {
    const selection: string[] = this.profilForm.get('domaineScientifique')?.value ?? [];
    return selection.includes(domaine);
  }

  basculerDomaine(domaine: string): void {
    const control = this.profilForm.get('domaineScientifique');
    const selection: string[] = [...(control?.value ?? [])];
    const index = selection.indexOf(domaine);
    if (index >= 0) {
      selection.splice(index, 1);
    } else {
      selection.push(domaine);
    }
    control?.setValue(selection);
    control?.markAsTouched();
  }

  /** Libellé du bouton de la liste déroulante : sélection courante ou invite. */
  resumeDomaines(): string {
    const selection: string[] = this.profilForm.get('domaineScientifique')?.value ?? [];
    return selection.length > 0 ? selection.join(', ') : 'Sélectionner un ou plusieurs domaines';
  }

  tousDomainesSelectionnes(): boolean {
    const selection: string[] = this.profilForm.get('domaineScientifique')?.value ?? [];
    return this.domainesScientifiques.length > 0 && selection.length === this.domainesScientifiques.length;
  }

  toggleTousDomaines(): void {
    const selection: string[] = this.tousDomainesSelectionnes()
      ? []
      : [...this.domainesScientifiques];
    this.profilForm.get('domaineScientifique')?.setValue(selection);
    this.profilForm.get('domaineScientifique')?.markAsTouched();
  }

  toggleDomainesDropdown(): void {
    this.domainesOpen = !this.domainesOpen;
  }

  addMotCle(): void {
    const trimmed = this.newMotCle.trim();
    if (trimmed && !this.motsCles.includes(trimmed)) {
      this.motsCles.push(trimmed);
      this.newMotCle = '';
    }
  }

  removeMotCle(mot: string): void {
    this.motsCles = this.motsCles.filter(m => m !== mot);
  }
}
