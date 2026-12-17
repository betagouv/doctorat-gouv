import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { AuthService } from '../../services/auth.service';
import { DirecteurTheseService } from '../../services/directeur-these.service';
import { SujetDt } from '../../models/profil.model';

type FiltreType = 'tous' | 'sujets' | 'offres';
type FiltreStatut = 'tous' | 'actifs' | 'inactifs';

@Component({
  selector: 'app-mes-offres-directeur-these',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './mes-offres-directeur-these.html',
  styleUrl: './mes-offres-directeur-these.scss',
})
export class MesOffresDirecteurThese implements OnInit {

  prenom = '';
  items: SujetDt[] = [];
  filtreType: FiltreType = 'tous';
  filtreStatut: FiltreStatut = 'tous';
  isLoading = true;
  errorMessage: string | null = null;
  /** Identifiants des cartes dont la bascule demandes est en cours (ticket 235). */
  demandesEnCours = new Set<number>();

  constructor(
    private titleService: Title,
    private authService: AuthService,
    private directeurService: DirecteurTheseService,
  ) {}

  ngOnInit(): void {
    this.titleService.setTitle('Mes offres - Espace directeur de these - Doctorat.gouv.fr');
    const user = this.authService.currentUser();
    if (user) {
      this.prenom = user.prenom;
    }
    this.loadItems();
  }

  loadItems(): void {
    this.isLoading = true;
    this.errorMessage = null;
    // getSujets() renvoie TOUS les sujets rattachés, y compris les offres
    // créées sur la plateforme (source DOCTORAT_GOUV) : une seule liste,
    // sans doublon, que les filtres découpent par type et par statut.
    this.directeurService.getSujets().subscribe({
      next: (data) => {
        this.items = this.trierParDefaut(data ?? []);
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
        this.errorMessage = 'Erreur lors du chargement de vos offres.';
      }
    });
  }

  setFiltreType(filtre: FiltreType): void {
    this.filtreType = filtre;
  }

  setFiltreStatut(filtre: FiltreStatut): void {
    this.filtreStatut = filtre;
  }

  /** Offre d'accompagnement créée sur la plateforme, versus sujet ADUM/Amethis. */
  estOffre(item: SujetDt): boolean {
    return item.source === 'DOCTORAT_GOUV';
  }

  isActif(item: SujetDt): boolean {
    return item.active === true;
  }

  /**
   * Demandes de mise en relation ouvertes (ticket 235).
   * null = jamais fermé (anciens sujets/offres) → considéré comme ouvert.
   */
  isDemandesOuvertes(item: SujetDt): boolean {
    return item.accepteDemandesMiseEnRelation !== false;
  }

  /** Seul le directeur principal peut fermer/rouvrir les demandes (pas la codirection). */
  peutGererDemandes(item: SujetDt): boolean {
    return item.role === 'DIRECTION';
  }

  /** Ferme ou rouvre les demandes de mise en relation sur la carte (ticket 235). */
  basculerDemandes(item: SujetDt): void {
    if (!this.peutGererDemandes(item) || this.demandesEnCours.has(item.id)) {
      return;
    }
    const cible = !this.isDemandesOuvertes(item);
    this.demandesEnCours.add(item.id);
    this.directeurService.setAccepteDemandes(item.id, cible).subscribe({
      next: (maj) => {
        item.accepteDemandesMiseEnRelation = maj?.accepteDemandesMiseEnRelation ?? cible;
        this.demandesEnCours.delete(item.id);
      },
      error: () => {
        this.demandesEnCours.delete(item.id);
        this.errorMessage = 'Impossible de modifier les demandes de mise en relation.';
      }
    });
  }

  /**
   * Convertit une date backend "yyyy-MM-dd HH:mm:ss" en timestamp.
   * Renvoie null si la valeur est absente ou invalide.
   */
  private timestamp(valeur: string | null | undefined): number | null {
    if (!valeur || !valeur.trim()) {
      return null;
    }
    const date = new Date(valeur.trim().replace(' ', 'T'));
    const temps = date.getTime();
    return isNaN(temps) ? null : temps;
  }

  /** Compare deux dates : null toujours en dernier, puis ordre croissant. */
  private comparerDatesCroissantes(a: string | null, b: string | null): number {
    const ta = this.timestamp(a);
    const tb = this.timestamp(b);
    if (ta === null && tb === null) return 0;
    if (ta === null) return 1;
    if (tb === null) return -1;
    return ta - tb;
  }

  /**
   * Tri par défaut (ticket 244) : éléments actifs d'abord, puis par date limite
   * de candidature croissante (la plus proche en premier, sans date en dernier).
   * À égalité : la mise en ligne la plus récente d'abord.
   */
  private trierParDefaut(items: SujetDt[]): SujetDt[] {
    return [...items].sort((a, b) => {
      const actifA = this.isActif(a) ? 0 : 1;
      const actifB = this.isActif(b) ? 0 : 1;
      if (actifA !== actifB) {
        return actifA - actifB;
      }
      const parLimite = this.comparerDatesCroissantes(a.dateLimiteCandidature, b.dateLimiteCandidature);
      if (parLimite !== 0) {
        return parLimite;
      }
      return this.comparerDatesCroissantes(b.dateMiseEnLigne, a.dateMiseEnLigne);
    });
  }

  /** Métadonnées secondaires condensées sur une seule ligne (ticket 244). */
  resumeMeta(item: SujetDt): string {
    return [item.etablissement, item.ecoleDoctorale, item.laboratoire, item.matricule]
      .filter((v): v is string => !!v && v.trim().length > 0)
      .join(' · ');
  }

  /** Date principale affichée : limite de candidature, sinon mise en ligne. */
  datePrincipale(item: SujetDt): string {
    if (item.dateLimiteCandidature) return `Candidatures jusqu'au ${item.dateLimiteCandidature}`;
    if (item.dateMiseEnLigne) return `Mis en ligne le ${item.dateMiseEnLigne}`;
    return 'Sans date limite';
  }

  /** « 1 demande reçue », « 3 demandes reçues ». */
  libelleDemandes(nb: number): string {
    return `${nb} demande${nb > 1 ? 's' : ''} reçue${nb > 1 ? 's' : ''}`;
  }

  get itemsFiltres(): SujetDt[] {
    let filtres = this.items;
    if (this.filtreType === 'sujets') {
      filtres = filtres.filter(i => !this.estOffre(i));
    } else if (this.filtreType === 'offres') {
      filtres = filtres.filter(i => this.estOffre(i));
    }
    if (this.filtreStatut === 'actifs') {
      filtres = filtres.filter(i => this.isActif(i));
    } else if (this.filtreStatut === 'inactifs') {
      filtres = filtres.filter(i => !this.isActif(i));
    }
    return filtres;
  }

  /** Applique le filtre de l'autre dimension : chaque groupe affiche des compteurs cohérents. */
  get itemsSousStatut(): SujetDt[] {
    if (this.filtreStatut === 'actifs') return this.items.filter(i => this.isActif(i));
    if (this.filtreStatut === 'inactifs') return this.items.filter(i => !this.isActif(i));
    return this.items;
  }

  get itemsSousType(): SujetDt[] {
    if (this.filtreType === 'sujets') return this.items.filter(i => !this.estOffre(i));
    if (this.filtreType === 'offres') return this.items.filter(i => this.estOffre(i));
    return this.items;
  }

  get nbTousType(): number {
    return this.itemsSousStatut.length;
  }

  get nbTousStatut(): number {
    return this.itemsSousType.length;
  }

  get nbSujets(): number {
    return this.itemsSousStatut.filter(i => !this.estOffre(i)).length;
  }

  get nbOffres(): number {
    return this.itemsSousStatut.filter(i => this.estOffre(i)).length;
  }

  get nbActifs(): number {
    return this.itemsSousType.filter(i => this.isActif(i)).length;
  }

  get nbInactifs(): number {
    return this.itemsSousType.filter(i => !this.isActif(i)).length;
  }

  /** Lien de détail : offre d'accompagnement ou sujet de thèse. */
  lienItem(item: SujetDt): string {
    return this.estOffre(item) ? '/offre-encadrement' : '/proposition';
  }
}
