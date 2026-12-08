import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CandidatService } from '../../services/candidat.service';
import { DemandeCandidatContextService } from '../../services/demande-candidat-context.service';
import { SearchFiltersService } from '../../services/search-filters-service';
import { MiseEnRelationDto, TableauDeBordCandidatItemBackend } from '../../models/mise-en-relation.model';

@Component({
  selector: 'app-tableau-de-bord-candidat',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule],
  templateUrl: './tableau-de-bord-candidat.html',
  styleUrl: './tableau-de-bord-candidat.scss',
})
export class TableauDeBordCandidat implements OnInit {

  prenom = 'Sacha';
  activeFilter: 'en_cours' | 'archivees' = 'en_cours';
  isLoading = false;
  errorMessage: string | null = null;

  brouillons: MiseEnRelationDto[] = [];
  enAttente: MiseEnRelationDto[] = [];
  misesEnRelation: MiseEnRelationDto[] = [];
  refusees: MiseEnRelationDto[] = [];
  archives: MiseEnRelationDto[] = [];
  archivesBrouillons: MiseEnRelationDto[] = [];
  archivesEnAttente: MiseEnRelationDto[] = [];
  archivesMisesEnRelation: MiseEnRelationDto[] = [];
  archivesRefusees: MiseEnRelationDto[] = [];
  archivageEnCours = new Set<number>();
  desarchivageEnCours = new Set<number>();

  /** Demande en attente de confirmation de suppression (ticket 224). */
  demandeASupprimer: MiseEnRelationDto | null = null;
  @ViewChild('dialogSuppression') dialogSuppression?: ElementRef<HTMLDialogElement>;

  savedFilters: any[] = [];
  alertsExpanded = true;
  showDeleteConfirm = false;
  filterToDelete: any = null;

  private allItems: TableauDeBordCandidatItemBackend[] = [];

  constructor(
    private titleService: Title,
    private candidatService: CandidatService,
    private demandeCandidatContext: DemandeCandidatContextService,
    private searchFiltersService: SearchFiltersService,
    private router: Router,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    this.titleService.setTitle('Tableau de bord — Doctorat.gouv.fr');
    try {
      const stored = localStorage.getItem('tdb-alerts-expanded');
      if (stored !== null) {
        this.alertsExpanded = stored === 'true';
      }
    } catch {
      // ignore
    }
    this.loadPrenom();
    this.loadDemandes();
    this.loadSavedFilters();
  }

  setFilter(filter: 'en_cours' | 'archivees'): void {
    this.activeFilter = filter;
  }

  /** Mémorise la demande sélectionnée (sans l'exposer dans l'URL). */
  selectDemande(id: number): void {
    this.demandeCandidatContext.setDemandeId(id);
  }

  /** Ouvre la page détail d'un brouillon en mode édition. */
  modifierBrouillon(item: MiseEnRelationDto, event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.demandeCandidatContext.setDemandeId(item.id);
    this.router.navigate(['/demande-candidat'], { queryParams: { edit: '1' } });
  }

  private loadPrenom(): void {
    this.candidatService.getProfil().subscribe({
      next: (profil) => {
        if (profil.prenom) {
          this.prenom = profil.prenom;
        }
      },
    });
  }

  private loadDemandes(): void {
    this.isLoading = true;
    this.errorMessage = null;
    this.candidatService.getDemandesMiseEnRelation().subscribe({
      next: (items) => {
        this.isLoading = false;
        this.repartirDemandes(items ?? []);
      },
      error: () => {
        this.isLoading = false;
        this.errorMessage = 'Erreur lors du chargement du tableau de bord.';
      },
    });
  }

  private loadSavedFilters(): void {
    this.candidatService.getFiltresRecherche().subscribe({
      next: (list: any[]) => {
        this.savedFilters = list ?? [];
      },
      error: (err) => {
        console.error('loadSavedFilters error', err);
        this.savedFilters = [];
      },
    });
  }

  getFiltreTags(filtres: any): { type: string; value: string }[] {
    const tags: { type: string; value: string }[] = [];
    (filtres?.discipline ?? []).forEach((v: string) => tags.push({ type: 'discipline', value: v }));
    (filtres?.localisation ?? []).forEach((v: string) => tags.push({ type: 'localisation', value: v }));
    (filtres?.laboratoire ?? []).forEach((v: string) => tags.push({ type: 'laboratoire', value: v }));
    (filtres?.ecole ?? []).forEach((v: string) => tags.push({ type: 'ecole', value: v }));
    (filtres?.defisSociete ?? []).forEach((v: string) => tags.push({ type: 'defisSociete', value: v }));
    (filtres?.annee ?? []).forEach((v: string) => tags.push({ type: 'annee', value: v }));
    return tags;
  }

  editFiltre(sf: any, event: Event): void {
    event.stopPropagation();
    const { scrollPosition, scrollTo, editingFilterId, ...rest } = sf?.filtres ?? sf?.filters ?? {};
    this.searchFiltersService.save({ ...rest, page: 0, scrollTo: 'info-banner', editingFilterId: sf?.id });
    this.router.navigate(['/search']);
  }

  deleteFiltre(sf: any, event: Event): void {
    event.stopPropagation();
    this.filterToDelete = sf;
    this.showDeleteConfirm = true;
  }

  cancelDeleteFilter(): void {
    this.showDeleteConfirm = false;
    this.filterToDelete = null;
  }

  confirmDeleteFilter(): void {
    const sf = this.filterToDelete;
    if (!sf) {
      this.cancelDeleteFilter();
      return;
    }
    this.candidatService.deleteFiltreRecherche(sf.id).subscribe({
      next: () => {
        this.loadSavedFilters();
      },
      error: () => {
        this.loadSavedFilters();
      },
    });
    this.cancelDeleteFilter();
  }

  toggleAlerteFilter(sf: any, event: Event): void {
    event.stopPropagation();
    const newActive = !sf.alerteActive;
    const frequence = newActive ? (sf.frequenceAlerte || 'HEBDOMADAIRE') : null;
    this.candidatService.updateAlerteFiltreRecherche(sf.id, newActive, frequence || undefined).subscribe({
      next: (res: any) => {
        sf.alerteActive = res?.alerteActive ?? newActive;
        sf.frequenceAlerte = res?.frequenceAlerte ?? frequence;
      }
    });
  }

  changeFrequenceFilter(sf: any, event: Event): void {
    event.stopPropagation();
    const frequence = (event.target as HTMLSelectElement).value;
    this.candidatService.updateAlerteFiltreRecherche(sf.id, true, frequence).subscribe({
      next: (res: any) => {
        sf.alerteActive = res?.alerteActive ?? true;
        sf.frequenceAlerte = res?.frequenceAlerte ?? frequence;
      }
    });
  }

  setFrequenceFilter(sf: any, frequence: string, event: Event): void {
    event.stopPropagation();
    this.candidatService.updateAlerteFiltreRecherche(sf.id, true, frequence).subscribe({
      next: (res: any) => {
        sf.alerteActive = res?.alerteActive ?? true;
        sf.frequenceAlerte = res?.frequenceAlerte ?? frequence;
      }
    });
  }

  toggleAlertsExpanded(): void {
    this.alertsExpanded = !this.alertsExpanded;
    try {
      localStorage.setItem('tdb-alerts-expanded', String(this.alertsExpanded));
    } catch {
      // ignore
    }
  }

  nouvelleAlerte(): void {
    this.searchFiltersService.save({ scrollTo: 'search-filters' });
    this.router.navigate(['/search']);
  }

  private repartirDemandes(items: TableauDeBordCandidatItemBackend[]): void {
    this.allItems = items;
    this.reorganiser();
  }

  private reorganiser(): void {
    this.brouillons = [];
    this.enAttente = [];
    this.misesEnRelation = [];
    this.refusees = [];
    this.archives = [];
    this.archivesBrouillons = [];
    this.archivesEnAttente = [];
    this.archivesMisesEnRelation = [];
    this.archivesRefusees = [];

    for (const item of this.allItems) {
      const archivee = item.archivee === true || item.statut === 'REFUSEE';
      const isBrouillon = item.statut === 'BROUILLON';
      const isAcceptee = item.statut === 'ACCEPTEE';
      const isRefusee = item.statut === 'REFUSEE';
      const mapped: MiseEnRelationDto = {
        id: item.id,
        propositionTheseId: item.propositionTheseId,
        titreSujet: item.titreSujet?.trim() ? item.titreSujet : 'Sans titre',
        etablissement: item.etablissement?.trim() ? item.etablissement : '—',
        encadrantNom: item.encadrantNom?.trim() ? item.encadrantNom : '—',
        dateContact: this.formatDate(item.dateContact),
        statut: archivee ? 'archive' : isBrouillon ? 'brouillon' : isAcceptee ? 'mise_en_relation' : isRefusee ? 'refusee' : 'en_attente',
        nbMessages: item.nbMessagesNonLus ?? undefined,
      };
      if (archivee) {
        this.archives.push(mapped);
        if (isBrouillon) {
          this.archivesBrouillons.push(mapped);
        } else if (isAcceptee) {
          this.archivesMisesEnRelation.push(mapped);
        } else if (isRefusee) {
          this.archivesRefusees.push(mapped);
        } else {
          this.archivesEnAttente.push(mapped);
        }
      } else if (isBrouillon) {
        this.brouillons.push(mapped);
      } else if (isAcceptee) {
        this.misesEnRelation.push(mapped);
      } else if (isRefusee) {
        this.refusees.push(mapped);
      } else {
        this.enAttente.push(mapped);
      }
    }
  }

  /** Ouvre la modale de confirmation avant archivage (ticket 224). */
  demanderSuppression(item: MiseEnRelationDto, event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.archivageEnCours.has(item.id)) {
      return;
    }
    this.demandeASupprimer = item;
    this.dialogSuppression?.nativeElement.showModal();
  }

  annulerSuppression(): void {
    this.demandeASupprimer = null;
    this.dialogSuppression?.nativeElement.close();
  }

  confirmerSuppression(): void {
    const item = this.demandeASupprimer;
    this.dialogSuppression?.nativeElement.close();
    this.demandeASupprimer = null;
    if (!item) {
      return;
    }
    this.supprimerDemande(item);
  }

  /** Appel API d'archivage, déclenché uniquement après confirmation. */
  private supprimerDemande(item: MiseEnRelationDto): void {
    if (this.archivageEnCours.has(item.id)) {
      return;
    }
    this.archivageEnCours.add(item.id);
    this.errorMessage = null;
    this.candidatService.archiverDemande(item.id).subscribe({
      next: () => {
        this.archivageEnCours.delete(item.id);
        const backendItem = this.allItems.find(i => i.id === item.id);
        if (backendItem) {
          backendItem.archivee = true;
        }
        this.reorganiser();
      },
      error: () => {
        this.archivageEnCours.delete(item.id);
        this.errorMessage = "Erreur lors de l'archivage de la demande.";
      },
    });
  }

  desarchiver(item: MiseEnRelationDto, event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.desarchivageEnCours.has(item.id)) {
      return;
    }
    this.desarchivageEnCours.add(item.id);
    this.errorMessage = null;
    this.candidatService.desarchiverDemande(item.id).subscribe({
      next: () => {
        this.desarchivageEnCours.delete(item.id);
        const backendItem = this.allItems.find(i => i.id === item.id);
        if (backendItem) {
          backendItem.archivee = false;
        }
        this.reorganiser();
      },
      error: () => {
        this.desarchivageEnCours.delete(item.id);
        this.errorMessage = this.translate.instant('TDB.UNARCHIVE_ERROR');
      },
    });
  }

  get hasNoResults(): boolean {
    if (this.activeFilter === 'archivees') {
      return !this.isLoading && !this.errorMessage && this.archives.length === 0;
    }
    return !this.isLoading && !this.errorMessage && this.brouillons.length === 0 && this.enAttente.length === 0 && this.misesEnRelation.length === 0;
  }

  private formatDate(isoDate: string | null): string {
    if (!isoDate) {
      return '—';
    }
    const date = new Date(isoDate);
    if (isNaN(date.getTime())) {
      return isoDate;
    }
    return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  }
}
