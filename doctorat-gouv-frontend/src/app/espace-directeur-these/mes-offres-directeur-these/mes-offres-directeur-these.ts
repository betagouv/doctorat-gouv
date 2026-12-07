import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { AuthService } from '../../services/auth.service';
import { DirecteurTheseService } from '../../services/directeur-these.service';
import { SujetDt } from '../../models/profil.model';

type Filtre = 'tous' | 'sujets' | 'offres' | 'actifs' | 'inactifs';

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
  filtre: Filtre = 'tous';
  isLoading = true;
  errorMessage: string | null = null;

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
        this.items = data ?? [];
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
        this.errorMessage = 'Erreur lors du chargement de vos offres.';
      }
    });
  }

  setFiltre(filtre: Filtre): void {
    this.filtre = filtre;
  }

  /** Offre d'accompagnement créée sur la plateforme, versus sujet ADUM/Amethis. */
  estOffre(item: SujetDt): boolean {
    return item.source === 'DOCTORAT_GOUV';
  }

  isActif(item: SujetDt): boolean {
    return item.active === true;
  }

  get itemsFiltres(): SujetDt[] {
    switch (this.filtre) {
      case 'sujets': return this.items.filter(i => !this.estOffre(i));
      case 'offres': return this.items.filter(i => this.estOffre(i));
      case 'actifs': return this.items.filter(i => this.isActif(i));
      case 'inactifs': return this.items.filter(i => !this.isActif(i));
      default: return this.items;
    }
  }

  get nbSujets(): number {
    return this.items.filter(i => !this.estOffre(i)).length;
  }

  get nbOffres(): number {
    return this.items.filter(i => this.estOffre(i)).length;
  }

  get nbActifs(): number {
    return this.items.filter(i => this.isActif(i)).length;
  }

  get nbInactifs(): number {
    return this.items.filter(i => !this.isActif(i)).length;
  }

  /** Lien de détail : offre d'accompagnement ou sujet de thèse. */
  lienItem(item: SujetDt): string {
    return this.estOffre(item) ? '/offre-encadrement' : '/proposition';
  }
}
