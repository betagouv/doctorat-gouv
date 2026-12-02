import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { AuthService } from '../../services/auth.service';
import { DemandeDtContextService } from '../../services/demande-dt-context.service';
import { DirecteurTheseService } from '../../services/directeur-these.service';
import { DemandeDt } from '../../models/profil.model';
import { PhotoSrcDirective } from '../../directives/photo-src.directive';

@Component({
  selector: 'app-tableau-de-bord-directeur-these',
  standalone: true,
  imports: [CommonModule, RouterModule, PhotoSrcDirective],
  templateUrl: './tableau-de-bord-directeur-these.html',
  styleUrl: './tableau-de-bord-directeur-these.scss',
})
export class TableauDeBordDirecteurThese implements OnInit {

  prenom = '';
  demandes: DemandeDt[] = [];
  activeFilter: 'en_cours' | 'archivees' = 'en_cours';
  photoCandidatError = false;
  isLoadingDemandes = true;
  errorDemandes: string | null = null;

  constructor(
    private titleService: Title,
    private authService: AuthService,
    private directeurService: DirecteurTheseService,
    private demandeDtContext: DemandeDtContextService,
  ) {}

  ngOnInit(): void {
    this.titleService.setTitle('Tableau de bord — Espace directeur de these — Doctorat.gouv.fr');
    const user = this.authService.currentUser();
    if (user) {
      this.prenom = user.prenom;
    }
    this.loadDemandes();
  }

  loadDemandes(): void {
    this.isLoadingDemandes = true;
    this.errorDemandes = null;
    this.directeurService.getDemandes().subscribe({
      next: (data) => {
        this.demandes = data ?? [];
        this.isLoadingDemandes = false;
      },
      error: () => {
        this.isLoadingDemandes = false;
        this.errorDemandes = 'Erreur lors du chargement des demandes de mise en relation.';
      }
    });
  }

  /** Mémorise la demande sélectionnée (sans l'exposer dans l'URL). */
  selectDemande(id: number): void {
    this.demandeDtContext.setDemandeId(id);
  }

  archivageEnCours = new Set<number>();
  desarchivageEnCours = new Set<number>();

  archiver(demande: DemandeDt, event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.archivageEnCours.has(demande.id)) return;
    this.archivageEnCours.add(demande.id);
    this.directeurService.archiverDemande(demande.id).subscribe({
      next: (updated) => {
        this.archivageEnCours.delete(demande.id);
        const idx = this.demandes.findIndex(d => d.id === demande.id);
        if (idx >= 0) this.demandes[idx] = updated;
      },
      error: () => this.archivageEnCours.delete(demande.id),
    });
  }

  desarchiver(demande: DemandeDt, event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.desarchivageEnCours.has(demande.id)) return;
    this.desarchivageEnCours.add(demande.id);
    this.directeurService.desarchiverDemande(demande.id).subscribe({
      next: (updated) => {
        this.desarchivageEnCours.delete(demande.id);
        const idx = this.demandes.findIndex(d => d.id === demande.id);
        if (idx >= 0) this.demandes[idx] = updated;
      },
      error: () => this.desarchivageEnCours.delete(demande.id),
    });
  }

  setFilter(filter: 'en_cours' | 'archivees'): void {
    this.activeFilter = filter;
  }

  /** Colonne EN ATTENTE : demandes envoyées, en attente de décision du DT. */
  get enAttente(): DemandeDt[] {
    return this.demandes.filter(d => d.statut === 'CREE' && !this.isArchivee(d));
  }

  /** Colonne MISES EN RELATION : demandes acceptées par le DT. */
  get misesEnRelation(): DemandeDt[] {
    return this.demandes.filter(d => d.statut === 'ACCEPTEE' && !this.isArchivee(d));
  }

  /** Colonne REFUSÉES. */
  get refusees(): DemandeDt[] {
    return this.demandes.filter(d => d.statut === 'REFUSEE');
  }

  /** Archivées - Mises en relation. */
  get archivesMisesEnRelation(): DemandeDt[] {
    return this.demandes.filter(d => d.statut === 'ACCEPTEE' && this.isArchivee(d));
  }

  /** Archivées - Refusées. */
  get archivesRefusees(): DemandeDt[] {
    return this.demandes.filter(d => d.statut === 'REFUSEE' && this.isArchivee(d));
  }

  private isArchivee(d: DemandeDt): boolean {
    return d.statut === 'REFUSEE' || d.archivee === true;
  }

  initiales(nom: string | null): string {
    if (!nom) {
      return '?';
    }
    return nom.trim().split(/\s+/).map(p => p.charAt(0)).join('').slice(0, 2).toUpperCase();
  }

  formatDateCandidature(dateTime: string | null): string {
    if (!dateTime) {
      return '—';
    }
    const date = new Date(dateTime.replace(' ', 'T'));
    if (isNaN(date.getTime())) {
      return dateTime;
    }
    const jour = date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const heure = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
    return `${jour} à ${heure}`;
  }
}
