import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, FormGroup, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Title, Meta } from '@angular/platform-browser';
import { InscriptionStoreService, InscriptionCoordonnees as InscriptionCoordonneesData, Demarche, RoleSelection } from '../../services/inscription-store.service';
import { AuthService } from '../../services/auth.service';
import { InscriptionRequest } from '../../models/utilisateur.model';
import { SITUATIONS, estSituationPartenaire } from '../../models/profil.model';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-inscription-coordonnees',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, TranslateModule],
  templateUrl: './inscription-coordonnees.html',
  styleUrl: './inscription-coordonnees.scss',
})
export class InscriptionCoordonnees implements OnInit {

  form: FormGroup;

  readonly situations = SITUATIONS;

  showPassword = false;
  isSubmitting = false;
  globalError: string | null = null;

  /**
   * URL de redirection vers le backend pour l'inscription via
   * Projets Recherche Connect (OIDC). Simple lien de navigation (jamais un
   * appel HttpClient). Le role est celui de l'onglet / carte de role selectionne.
   */
  get prcLoginUrl(): string {
    return `${environment.apiUrl}/prc/login?role=${this.isDirecteur ? 'DIRECTEUR_THESE' : 'CANDIDAT'}`;
  }

  /**
   * Mode manuel (email + mot de passe) : desactive.
   * La creation d'un compte se fait exclusivement via PRC.
   * Conserve pour une reactivation future (comme sur la page de connexion).
   */
  readonly afficherConnexionManuelle = false;

  /** Le visiteur n'est pas connecte : creation de compte uniquement via PRC. */
  get anonyme(): boolean {
    return !this.authService.isLoggedIn();
  }

  /** Affiche les champs de profil et le bouton Continuer. */
  get afficherChampsProfil(): boolean {
    return this.completionMode || this.afficherConnexionManuelle;
  }

  /**
   * Indique si le bouton PRC est actif : PRC configure ET client OIDC decouvert.
   * Sinon le bouton reste visible mais grise (cf. shared/sso-bouton.scss).
   */
  prcDisponible = false;

  constructor(
    private fb: FormBuilder,
    private translate: TranslateService,
    private titleService: Title,
    private metaService: Meta,
    private store: InscriptionStoreService,
    private router: Router,
    private authService: AuthService,
    private http: HttpClient,
  ) {
    this.form = this.fb.group({
      role: ['CANDIDAT', [Validators.required]],
      demarche: ['DOCTORAT', [Validators.required]],
      nom: ['', [Validators.required, Validators.maxLength(100)]],
      prenom: ['', [Validators.required, Validators.maxLength(100)]],
      civilite: [''],
      situation: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      telephone: ['', [Validators.maxLength(20), Validators.pattern(/^[\d\s+().-]+$/)]],
      motDePasse: ['', [Validators.required, Validators.minLength(12)]],
      confirmationMdp: ['', [Validators.required]],
      masterConfirme: [false, [Validators.requiredTrue]],
    }, { validators: [motsDePasseIdentiques] });
  }

  ngOnInit(): void {
    this.titleService.setTitle(this.translate.instant('INSCRIPTION.META_TITLE'));
    this.metaService.updateTag({
      name: 'description',
      content: this.translate.instant('INSCRIPTION.META_DESCRIPTION'),
    });

    this.situation?.valueChanges.subscribe(() => this.majValidationMaster());
    // Ticket 222 : la case master dépend de la démarche choisie (DOCTORAT uniquement).
    this.demarche?.valueChanges.subscribe(() => this.majValidationMaster());

    // Mode completion de profil (compte cree via PRC) : identite pre-remplie et verrouillee.
    if (this.completionMode) {
      const user = this.authService.currentUser();
      if (user) {
        this.form.patchValue({
          role: 'CANDIDAT',
          nom: user.nom ?? '',
          prenom: user.prenom ?? '',
          email: user.email ?? '',
        });
        this.role?.disable();
        this.nom?.disable();
        this.prenom?.disable();
        this.email?.disable();
        this.motDePasse?.clearValidators();
        this.confirmationMdp?.clearValidators();
        this.motDePasse?.updateValueAndValidity();
        this.confirmationMdp?.updateValueAndValidity();
        this.motDePasse?.setValue('');
        this.confirmationMdp?.setValue('');
      }
    } else {
      // Retour depuis l'etape 2 : restaure les champs deja saisis (etat conserve dans le store).
      const enregistre = this.store.coordonnees();
      if (enregistre) {
        this.form.patchValue({
          role: enregistre.role ?? 'CANDIDAT',
          demarche: enregistre.demarche,
          nom: enregistre.nom,
          prenom: enregistre.prenom,
          civilite: enregistre.civilite ?? '',
          situation: enregistre.situation ?? '',
          email: enregistre.email,
          telephone: enregistre.telephone ?? '',
          motDePasse: enregistre.motDePasse ?? '',
          confirmationMdp: enregistre.motDePasse ?? '',
          masterConfirme: enregistre.masterConfirme ?? false,
        });
        if (this.role?.value === 'DIRECTEUR_THESE') {
          this.onRoleChange();
        }
      }
    }

    // PRC est optionnel : bouton actif seulement si le backend confirme
    // a la fois actif (issuer defini) et ready (client OIDC decouvert).
    this.http.get<{ actif: boolean; ready: boolean; endSessionEndpoint: string | null }>(`${environment.apiUrl}/prc/statut`).subscribe({
      next: (statut) => {
        this.prcDisponible = statut.actif && statut.ready;
        if (statut.endSessionEndpoint) {
          this.authService.setEndSessionUrl(statut.endSessionEndpoint);
        }
      },
      error: () => (this.prcDisponible = false),
    });
  }

  get completionMode(): boolean {
    const user = this.authService.currentUser();
    return !!user && user.role === 'CANDIDAT' && this.authService.isLoggedIn();
  }

  get role() { return this.form.get('role'); }
  get demarche() { return this.form.get('demarche'); }
  get nom() { return this.form.get('nom'); }
  get prenom() { return this.form.get('prenom'); }
  get civilite() { return this.form.get('civilite'); }
  get situation() { return this.form.get('situation'); }
  get email() { return this.form.get('email'); }
  get telephone() { return this.form.get('telephone'); }
  get motDePasse() { return this.form.get('motDePasse'); }
  get confirmationMdp() { return this.form.get('confirmationMdp'); }
  get masterConfirme() { return this.form.get('masterConfirme'); }

  get isDirecteur(): boolean {
    return this.role?.value === 'DIRECTEUR_THESE';
  }

  get estPartenaire(): boolean {
    return estSituationPartenaire(this.situation?.value);
  }

  /** Démarche « J'envisage de préparer moi-même un doctorat » (ticket 222). */
  get estDoctorat(): boolean {
    return this.demarche?.value === 'DOCTORAT';
  }

  /** Le master n'est requis que pour la démarche « préparer moi-même un doctorat », hors profils partenariat. */
  private majValidationMaster(): void {
    if (this.isDirecteur) {
      return;
    }
    if (this.estPartenaire || !this.estDoctorat) {
      this.masterConfirme?.clearValidators();
      this.masterConfirme?.setValue(false, { emitEvent: false });
    } else {
      this.masterConfirme?.setValidators([Validators.requiredTrue]);
    }
    this.masterConfirme?.updateValueAndValidity();
  }

  onRoleChange(): void {
    if (this.isDirecteur) {
      this.nom?.clearValidators();
      this.prenom?.clearValidators();
      this.email?.clearValidators();
      this.motDePasse?.clearValidators();
      this.confirmationMdp?.clearValidators();
      this.situation?.clearValidators();
      this.situation?.setValue('');
      this.masterConfirme?.clearValidators();
      this.masterConfirme?.setValue(false);
      this.demarche?.clearValidators();
      this.demarche?.setValue('DOCTORAT');
    } else {
      this.nom?.setValidators([Validators.required, Validators.maxLength(100)]);
      this.prenom?.setValidators([Validators.required, Validators.maxLength(100)]);
      this.email?.setValidators([Validators.required, Validators.email]);
      this.motDePasse?.setValidators([Validators.required, Validators.minLength(12)]);
      this.confirmationMdp?.setValidators([Validators.required]);
      this.situation?.setValidators([Validators.required]);
      this.situation?.markAsPristine();
      this.majValidationMaster();
      if (!this.estPartenaire) {
        this.masterConfirme?.markAsPristine();
      }
      this.demarche?.setValidators([Validators.required]);
      this.demarche?.markAsPristine();
    }
    this.nom?.updateValueAndValidity();
    this.prenom?.updateValueAndValidity();
    this.email?.updateValueAndValidity();
    this.motDePasse?.updateValueAndValidity();
    this.confirmationMdp?.updateValueAndValidity();
    this.situation?.updateValueAndValidity();
    this.demarche?.updateValueAndValidity();
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();

    if (this.isDirecteur) {
      this.inscrireDirecteur(value);
    } else {
      this.inscrireCandidat(value);
    }
  }

  private inscrireCandidat(value: any): void {
    const coordonnees: InscriptionCoordonneesData = {
      role: 'CANDIDAT',
      demarche: value.demarche as Demarche,
      nom: value.nom,
      prenom: value.prenom,
      civilite: value.civilite || undefined,
      situation: value.situation,
      email: value.email,
      telephone: value.telephone || undefined,
      motDePasse: this.completionMode ? undefined : value.motDePasse,
      masterConfirme: value.masterConfirme,
    };

    this.store.setCoordonnees(coordonnees);
    this.router.navigate(['/inscription/documents']);
  }

  private inscrireDirecteur(value: any): void {
    this.isSubmitting = true;
    this.globalError = null;

    const request: InscriptionRequest = {
      email: value.email,
      motDePasse: value.motDePasse,
      prenom: value.prenom,
      nom: value.nom,
      role: 'DIRECTEUR_THESE',
    };

    this.authService.inscription(request).subscribe({
      next: () => {
        this.store.clear();
        this.router.navigate(['/inscription/terminee']);
      },
      error: (err) => {
        this.isSubmitting = false;
        this.globalError = err?.error?.error || this.translate.instant('INSCRIPTION.ERROR_SUBMIT');
      }
    });
  }
}

function motsDePasseIdentiques(group: AbstractControl): ValidationErrors | null {
  const mdp = group.get('motDePasse')?.value;
  const conf = group.get('confirmationMdp')?.value;
  return mdp && conf && mdp !== conf ? { passwordMismatch: true } : null;
}
