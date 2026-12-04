import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, FormGroup, Validators } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Title, Meta } from '@angular/platform-browser';
import { AuthService } from '../services/auth.service';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-connexion',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, TranslateModule],
  templateUrl: './connexion.html',
  styleUrl: './connexion.scss',
})
export class Connexion implements OnInit, OnDestroy {

  loginForm: FormGroup;
  showPassword = false;
  globalError: string | null = null;
  isSubmitting = false;
  private langChangeSub?: Subscription;

  /** Rôle choisi sur la page de connexion (aucun par défaut : choix explicite). */
  selectedRole: 'demandeur' | 'directeur' | null = null;

  /** Affiche la connexion manuelle pour le demandeur (masquée pour le moment, conservée pour réactivation future). */
  afficherConnexionManuelleDemandeur = false;

  /** Affiche la connexion manuelle pour le directeur de thèse (masquée pour le moment, conservée pour réactivation future). */
  afficherConnexionManuelleDirecteur = false;

  /** Affichage ancien (PRC + formulaire simultanés) pour comparaison en recette. */
  affichageAncien = false;

  /**
   * URL de redirection vers le backend pour l'authentification via
   * Projets Recherche Connect (OIDC). C'est une redirection navigateur
   * (jamais un appel HttpClient) : le backend enregistre le rôle en session
   * puis renvoie vers la mire PRC.
   * Le rôle est dérivé de l'onglet sélectionné : CANDIDAT pour le demandeur,
   * DIRECTEUR_THESE pour la direction de thèse.
   */
  get prcLoginUrl(): string {
    const role = this.selectedRole === 'demandeur' ? 'CANDIDAT' : 'DIRECTEUR_THESE';
    return `${environment.apiUrl}/prc/login?role=${role}`;
  }

  /**
   * Indique si le bouton PRC est visible : actif *et* prêt (client OIDC découvert).
   */
  prcDisponible = false;

  /** Message d'erreur affiché si le backend indique que PRC n'est pas prêt. */
  prcErreur = false;
  prcNonInvite = false;
  prcRoleMismatch = false;

  constructor(
    private fb: FormBuilder,
    private translate: TranslateService,
    private titleService: Title,
    private metaService: Meta,
    private authService: AuthService,
    private http: HttpClient, // AJOUTER HttpClient pour interroger /api/prc/statut
    private router: Router,
    private route: ActivatedRoute
  ) {
    this.loginForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required]]
    });
  }

  ngOnInit(): void {
    const applyTitle = () => {
      this.titleService.setTitle(this.translate.instant('CONNEXION.META_TITLE'));
      this.metaService.updateTag({ name: 'description', content: this.translate.instant('CONNEXION.META_DESCRIPTION') });
    };
    applyTitle();
    this.langChangeSub = this.translate.onLangChange.subscribe(() => applyTitle());

    // Retour d'authentification PRC en échec (SecurityConfig renvoie vers /connexion?erreur=prc)
    this.prcErreur = this.route.snapshot.queryParams['erreur'] === 'prc';
    this.prcNonInvite = this.route.snapshot.queryParams['erreur'] === 'prc_non_invite';
    this.prcRoleMismatch = this.route.snapshot.queryParams['erreur'] === 'prc_role_mismatch';

    // PRC est optionnel : on n'affiche le bouton que si le backend confirme à la fois actif *et* prêt.
    this.http.get<{ actif: boolean; ready: boolean; endSessionEndpoint: string | null }>(`${environment.apiUrl}/prc/statut`).subscribe({
      next: (statut) => {
        this.prcDisponible = statut.actif && statut.ready;
        // Stocke l'URL de déconnexion PRC pour le composant /logout (phase 1 : côté front).
        if (statut.endSessionEndpoint) {
          this.authService.setEndSessionUrl(statut.endSessionEndpoint);
        }
      },
      error: () => this.prcDisponible = false
    });

    // Déjà connecté (login classique ou retour PRC avec ?token= traité au boot) :
    // inutile d'afficher le formulaire, on va directement au tableau de bord.
    if (this.authService.isLoggedIn()) {
      const returnUrl = this.route.snapshot.queryParams['returnUrl'];
      if (returnUrl) {
        this.router.navigateByUrl(returnUrl);
        return;
      }

      const user = this.authService.currentUser();
      if (user?.role === 'DIRECTEUR_THESE') {
        this.router.navigate(['/tableau-de-bord-directeur-these']);
      } else {
        this.router.navigate(['/tableau-de-bord-demandeur']);
      }
    }
  }

  toggleAffichage(): void {
    this.affichageAncien = !this.affichageAncien;
  }

  selectRole(role: 'demandeur' | 'directeur'): void {
    this.selectedRole = role;
    this.globalError = null;
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  get email() {
    return this.loginForm.get('email');
  }

  get password() {
    return this.loginForm.get('password');
  }

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    this.globalError = null;

    this.authService.login({
      email: this.loginForm.value.email,
      motDePasse: this.loginForm.value.password
    }).subscribe({
      next: () => {
        const returnUrl = this.route.snapshot.queryParams['returnUrl'];
        if (returnUrl) {
          this.router.navigateByUrl(returnUrl);
        } else {
          const user = this.authService.currentUser();
          if (user?.role === 'DIRECTEUR_THESE') {
            this.router.navigate(['/tableau-de-bord-directeur-these']);
          } else {
            this.router.navigate(['/tableau-de-bord-demandeur']);
          }
        }
      },
      error: (err) => {
        this.isSubmitting = false;
        if (err.status === 401 || err.status === 400) {
          this.globalError = this.translate.instant('CONNEXION.ERROR_INVALID_CREDENTIALS');
        } else if (err.status === 503) {
          this.globalError = this.translate.instant('CONNEXION.ERROR_PRC_NOT_ENABLED');
        } else {
          this.globalError = this.translate.instant('CONNEXION.ERROR_SERVICE_TEMPORARILY_UNAVAILABLE');
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.langChangeSub?.unsubscribe();
  }
}