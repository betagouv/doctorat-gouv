/*****************************************************************************************
 *  SEARCH COMPONENT – version « filtre par filtre » (standalone)
 *
 *  Ce composant :
 *   • charge les options de chaque filtre via FilterService
 *   • expose un champ model distinct pour chaque filtre
 *   • construit l’objet de recherche à la volée
 *
 *  Remarque : Il faut disposer d’un endpoint API qui renvoie
 *  toutes les listes d’options (ex. GET /api/filters/all) ou, à défaut,
 *  plusieurs endpoints séparés.
 *  
 *****************************************************************************************/

import { Component, OnInit, OnDestroy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { Subscription, Subject } from 'rxjs';
import { debounceTime } from 'rxjs/operators';

import { PropositionTheseService } from '../services/proposition-these-service';
import { PropositionTheseDto } from '../models/proposition-these-dto.model';
import { FilterService, AllFilterOptions } from '../services/filter.service';
import { SearchFiltersService, SavedSearchFilter } from '../services/search-filters-service';
import { AuthService } from '../services/auth.service';
import { CandidatService } from '../services/candidat.service';

import { DsfrHeaderModule } from '@edugouvfr/ngx-dsfr';
import { DsfrTagModule } from '@edugouvfr/ngx-dsfr';
import { DsfrFooterModule } from '@edugouvfr/ngx-dsfr';
import { DsfrButtonModule } from '@edugouvfr/ngx-dsfr';

import { TranslateModule } from '@ngx-translate/core';
import { TranslateService } from '@ngx-translate/core';
import { Nl2brPipe } from '../pipes/nl2br-pipe';

import { DynamicDatePipe } from '../pipes/dynamic-date-pipe';
import { ViewEncapsulation } from '@angular/core';
import { Title, Meta } from '@angular/platform-browser';

import { environment } from '../../environments/environment';

type MultiFilterKey =
  'discipline' |
  'localisation' |
  'laboratoire' |
  'ecole' |
  'defisSociete' |
  'annee';

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    DsfrHeaderModule,
    DsfrTagModule,
    DsfrFooterModule,
    DsfrButtonModule,
	TranslateModule,
	DynamicDatePipe,
	Nl2brPipe
  ],
  templateUrl: './search.html',
  styleUrls: ['./search.scss'],
  encapsulation: ViewEncapsulation.None
})
export class Search implements OnInit, OnDestroy {
	
  // --- Filtres actifs pour typeOffer ---
  activeFilter: 'all' | 'thesis' | 'supervision' = 'all';

  // Ticket 235 : masquer les sujets pour lesquels la direction de thèse a
  // signalé au dépôt qu'une ou plusieurs personnes ont déjà été mises en relation.
  masquerSujetsAttribues = false;

  // Ticket 235 (bloc 4) : statut des sujets/offres affichés (« actifs » par défaut).
  statutSujet: 'actifs' | 'inactifs' | 'tous' = 'actifs';

  /* ------------------- Pagination ------------------- */
  pageSize = 27;
  currentPage = 0;
  totalPages = 0;
  totalResults = 0;
  isInitialLoad = true;

  
  /* ------------------- Tri ------------------- */
  sortField: 'dateMiseEnLigne' | 'dateLimiteCandidature' | 'relevance' = 'dateMiseEnLigne';
  sortDirection: 'ASC' | 'DESC' = 'DESC';
  sortOpen = false;


  /* ------------------- Modèle de recherche ------------------- */
  query = '';

  discipline: string[] = [];
  localisation: string[] = [];
  laboratoire: string[] = [];
  ecole: string[] = [];
  defisSociete: string[] = [];
  ecoleDoctoraleNumero = '';
  etablissementRor = '';
  annee: string[] = [];

  /* ------------------- Options ------------------- */
  disciplineOpts: string[] = [];
  localisationOpts: string[] = [];
  laboratoireOpts: string[] = [];
  ecoleOpts: string[] = [];
  defisSocieteOpts: string[] = [];
  anneeOpts: string[] = [];

  /* ------------------- Dropdown states ------------------- */
  disciplineOpen = false;
  localisationOpen = false;
  laboratoireOpen = false;
  ecoleOpen = false;
  defisSocieteOpen = false;
  anneeOpen = false;

  /* ------------------- Search inside dropdown ------------------- */
  disciplineSearch = '';
  localisationSearch = '';
  laboratoireSearch = '';
  ecoleSearch = '';
  defisSocieteSearch = '';

  /* ------------------- UI ------------------- */
  showMoreFilters = false;
  results: PropositionTheseDto[] = [];
  view: 'liste' | 'carte' = 'liste';

  /* ------------------- Filtres enregistrés (candidat) ------------------- */
  savedFilters: SavedSearchFilter[] = [];
  savedFilterName = '';
  showSaveFilterPrompt = false;
  activeSavedFilterId: string | null = null;
  editingFilterId: string | null = null;
  isSearchSaved = false;
  showDashboardLink = false;
  private pendingFiltreId: string | null = null;
  private applyingSavedFilter = false;


  /* ------------------- Reactive trigger ------------------- */
  private filterChanges$ = new Subject<void>();
  private filterSub!: Subscription;
  
  
  // --- Recherche IA Albert ---
  useAlbert = false;
  useScaleway = false;
  useSql = false;                     // recherche SQL en complément d'Albert
  albertQuery = '';                   // texte saisi (mode legacy)
  albertSearchQuery = '';             // texte saisi pour la recherche structurée
  albertResult: string | null = null; // résultat texte (mode legacy)
  isAlbertLoading = false;            // spinner
  isAlbertSearchActive = false;       // vrai quand on est en mode Albert enrichi

  // Données structurées retournées par /api/albert/propositions
  albertScores: Record<number, number> = {};
  albertMatchedTypes: Record<number, string> = {};
  albertSuggestedKeywords: string[] = [];
  aiMessage: string | null = null;

  // Interface pour la réponse Albert enrichie
  private albertResponseData: any = null;

  // --- Recherche vectorielle Scaleway ---
  scalewayQuery = '';
  isScalewayActive = false;
  isScalewayLoading = false;
  useSequentialLoading = false;
  loadingStep = 0;
  private loadingInterval: any;
  activeIntentFilter: ('location' | 'funding')[] = [];
  showScoreBadges = false;
  scalewayVectorScores: Record<number, number> = {};
  scalewayScores: Record<number, number> = {};
  scalewayRelevanceLevels: Record<number, string> = {};
  scalewayMatchedTypes: Record<number, string> = {};
  ambigueThreshold = 20;
  showAmbigueMessage = false;
  showAmbigueTooMany = false;
  scalewayResultsTresPertinent: any[] = [];
  scalewayResultsOther: any[] = [];
  carouselDotIndex = 0;
  locationNotMatched = false;
  locationMatchedMap: Record<string, boolean> = {};
  fundingMatchedMap: Record<string, boolean> = {};
  intents: Record<string, string> = {};
  private scalewayResponseData: any = null;

  
  /* ------------------- Translations pour les filtres ------------------- */
  disciplineTranslations: Record<string, string> = {
    "Mathématiques et leurs interactions": "Mathematics and their interactions",
    "Physique": "Physics",
    "Sciences de la terre et de l'univers, espace": "Earth and universe sciences, space",
    "Chimie": "Chemistry",
    "Biologie, médecine et santé": "Biology, medicine and health",
    "Sciences humaines et humanités": "Human sciences and humanities",
    "Sciences de la société": "Social sciences",
    "Sciences pour l'ingénieur": "Engineering sciences",
    "Sciences et technologies de l'information et de la communication":
    "Information and communication sciences and technologies",
    "Sciences agronomiques et écologiques": "Agronomic and ecological sciences"
  };
  
  defisSocieteTranslations: Record<string, string> = {
    // Défis de société
    "Santé": "Health",
    "Culture, créativité, société": "Culture, creativity, society",
    "Sécurité civile pour la société": "Civil security for society",
    "Numérique, industrie, espace": "Digital, industry, space",
    "Climat, énergie, mobilité": "Climate, energy, mobility",
    "Alimentation, bioéconomie, ressources naturelles, agriculture et environnement":
      "Food, bioeconomy, natural resources, agriculture and environment",

    // ODD (ONU)
    "Pas de pauvreté": "No Poverty",
    "Faim \"zéro\"": "Zero Hunger",
    "Bonne santé et bien-être": "Good Health and Well-being",
    "Éducation de qualité": "Quality Education",
    "Égalité entre les sexes": "Gender Equality",
    "Eau propre et assainissement": "Clean Water and Sanitation",
    "Énergie propre et d'un coût abordable": "Affordable and Clean Energy",
    "Travail décent et croissance économique": "Decent Work and Economic Growth",
    "Industrie, innovation et infrastructure": "Industry, Innovation and Infrastructure",
    "Inégalités réduites": "Reduced Inequalities",
    "Villes et communautés durables": "Sustainable Cities and Communities",
    "Consommation et production responsables": "Responsible Consumption and Production",
    "Mesures relatives à la lutte contre les changements climatiques": "Climate Action",
    "Vie aquatique": "Life Below Water",
    "Vie terrestre": "Life on Land",
    "Paix, justice et institutions efficaces": "Peace, Justice and Strong Institutions",
    "Partenariats pour la réalisation des objectifs": "Partnerships for the Goals"
  };

  constructor(
	private route: ActivatedRoute,
    private router: Router,
    private propositionService: PropositionTheseService,
    private filterService: FilterService,
	private searchFiltersService: SearchFiltersService,
	private candidatService: CandidatService,
	public authService: AuthService,
	public translate: TranslateService,
	private titleService: Title,
	private metaService: Meta
  ) {}

  /* ------------------- Lifecycle ------------------- */
  ngOnInit(): void {
	  document.addEventListener('click', this.handleClickOutside.bind(this));
	  
	  // Charger les filtres enregistrés
	  if (this.isCandidateConnected()) {
	    this.candidatService.getFiltresRecherche().subscribe({
	      next: (list: any[]) => {
	        this.savedFilters = (list || []).map((sf: any) => ({
	          id: sf.id,
	          name: sf.nom ?? sf.name,
	          filters: sf.filtres ?? sf.filters,
	          createdAt: sf.dateCreation ? new Date(sf.dateCreation).getTime() : Date.now(),
	          alerteActive: sf.alerteActive ?? false,
	          frequenceAlerte: sf.frequenceAlerte ?? null,
	        })) as SavedSearchFilter[];

	        if (this.pendingFiltreId) {
	          const match = this.savedFilters.find(sf => sf.id === this.pendingFiltreId);
	          if (match) {
	            this.applySavedFilter(match);
	          }
	          this.pendingFiltreId = null;
	        } else {
	          this.syncActiveSavedFilter();
	        }
	      },
	      error: () => {
	        this.savedFilters = this.searchFiltersService.getSavedFilters();
	        this.syncActiveSavedFilter();
	      }
	    });
	  } else {
	    this.savedFilters = this.searchFiltersService.getSavedFilters();
	    this.syncActiveSavedFilter();
	  }

	  // Restaurer les filtres sauvegardés
	  const savedFilters = this.searchFiltersService.load();
	  
	  let urlHasEtablissementRor = false;
	  let urlHasEcoleDoctorale = false;

	  const urlParams = this.route.snapshot.queryParams;

	  if (urlParams['filtre']) {
	    this.pendingFiltreId = String(urlParams['filtre']);
	  }

	  if (this.pendingFiltreId && !this.isCandidateConnected()) {
	    this.router.navigate(['/connexion'], { queryParams: { returnUrl: `/recherche?filtre=${this.pendingFiltreId}` } });
	    return;
	  }
	  if (urlParams['ecoledoctorale']) {
		  this.discipline = savedFilters?.discipline || [];
		  this.localisation = savedFilters?.localisation || [];
		  this.laboratoire = savedFilters?.laboratoire || [];
		  this.ecole = savedFilters?.ecole || [];
		  this.defisSociete = savedFilters?.defisSociete || [];
		  this.annee = savedFilters?.annee || [];
		  this.etablissementRor = '';
		  this.query = '';
		  this.ecoleDoctoraleNumero = urlParams['ecoledoctorale'];
		  urlHasEcoleDoctorale = true;
	  }

	  if (urlParams['etablissementror']) {
		  this.discipline = savedFilters?.discipline || [];
		  this.localisation = savedFilters?.localisation || [];
		  this.laboratoire = savedFilters?.laboratoire || [];
		  this.ecole = savedFilters?.ecole || [];
		  this.defisSociete = savedFilters?.defisSociete || [];
		  this.annee = savedFilters?.annee || [];
		  this.ecoleDoctoraleNumero = '';
		  this.query = '';
		  this.etablissementRor = urlParams['etablissementror'];
		  urlHasEtablissementRor = true;
	  }
	  
	  this.anneeOpts = this.generateYears();

	  this.loadFilterOptions();
	  
	  if (savedFilters) {
	    this.query = savedFilters.query || '';
	    this.discipline = Array.isArray(savedFilters.discipline) ? savedFilters.discipline : [];
	    this.localisation = Array.isArray(savedFilters.localisation) ? savedFilters.localisation : [];
	    this.laboratoire = Array.isArray(savedFilters.laboratoire) ? savedFilters.laboratoire : [];
	    this.ecole = Array.isArray(savedFilters.ecole) ? savedFilters.ecole : [];
	    this.defisSociete = Array.isArray(savedFilters.defisSociete) ? savedFilters.defisSociete : [];
		this.annee = Array.isArray(savedFilters.annee) ? savedFilters.annee : [];
		this.showMoreFilters = savedFilters.showMoreFilters ?? false;
		this.masquerSujetsAttribues = savedFilters.masquerSujetsAttribues ?? false;
		this.statutSujet = savedFilters.statutSujet || 'actifs';
		
		if (!urlHasEtablissementRor) {
		    this.etablissementRor = savedFilters.etablissementRor || '';
		}
		
		if (!urlHasEcoleDoctorale) {
			this.ecoleDoctoraleNumero = savedFilters.ecoleDoctoraleNumero || '';
		}
		
		if (savedFilters.typeProposition) {
		  this.activeFilter = savedFilters.typeProposition;
		}

		if (savedFilters.editingFilterId) {
		  this.editingFilterId = savedFilters.editingFilterId;
		}
		
		if (savedFilters.sortField) {
		  this.sortField = savedFilters.sortField;
		}

 		if (savedFilters.sortDirection) {
 		  this.sortDirection = savedFilters.sortDirection;
 		}
 		
         this.currentPage = savedFilters.page ?? 0;

		this.albertSearchQuery = savedFilters.albertSearchQuery || '';
		this.useAlbert = savedFilters.useAlbert || false;
		this.isAlbertSearchActive = false;
		this.albertScores = savedFilters.albertScores || {};
		this.albertMatchedTypes = savedFilters.albertMatchedTypes || {};
		this.albertSuggestedKeywords = savedFilters.albertSuggestedKeywords || [];

		this.scalewayQuery = savedFilters.scalewayQuery || '';
		this.useScaleway = savedFilters.useScaleway || false;
		this.isScalewayActive = savedFilters.isScalewayActive || false;
		this.scalewayScores = savedFilters.scalewayScores || {};
		this.scalewayVectorScores = savedFilters.scalewayVectorScores || {};
		this.scalewayRelevanceLevels = savedFilters.scalewayRelevanceLevels || {};
		this.scalewayMatchedTypes = savedFilters.scalewayMatchedTypes || {};
		this.locationNotMatched = savedFilters.locationNotMatched || false;
		this.locationMatchedMap = savedFilters.locationMatchedMap || {};
		this.fundingMatchedMap = savedFilters.fundingMatchedMap || {};
		this.intents = savedFilters.intents || {};

		if (urlParams['useSql'] !== undefined) {
		  this.useSql = urlParams['useSql'] === 'true';
		}
	  }

	// Charger les résultats avec les filtres restaurés ou dès l'arrivée sur la page
	if (this.isScalewayActive && this.scalewayQuery.trim()) {
	  this.onScalewaySearch();
	} else if (this.isAlbertSearchActive && this.albertSearchQuery.trim()) {
	  this.onAlbertSearchPropositions();
	} else {
	  this.onSearch(this.currentPage);
	}
	if (!this.isCandidateConnected()) {
	  this.syncActiveSavedFilter();
	}
	this.isInitialLoad = false;

	const titre = this.translate.currentLang === 'en'
	  ? 'Search a PhD thesis — Doctorat.gouv.fr'
	  : 'Rechercher un sujet de thèse — Doctorat.gouv.fr';
	this.titleService.setTitle(titre);

	const description = this.translate.currentLang === 'en'
	  ? 'Search for PhD thesis topics and doctoral offers on the national PhD platform. Filter by discipline, location, research laboratory and more.'
	  : 'Recherchez des sujets de thèse et offres de doctorat sur la plateforme nationale du doctorat. Filtrez par discipline, localisation, laboratoire de recherche et bien plus.';
	this.metaService.updateTag({ name: 'description', content: description });

    this.filterSub = this.filterChanges$
      .pipe(debounceTime(300))
      .subscribe(() => {
        if (this.isScalewayActive && this.scalewayQuery.trim()) {
          this.onScalewaySearch();
        } else {
          this.onSearch(0);
        }
      });
  }
  
  ngAfterViewInit(): void {
    const savedScrollPos = this.searchFiltersService.load();

    if (savedScrollPos?.scrollPosition) {
      const target = savedScrollPos.scrollPosition;

      const interval = setInterval(() => {
        const cards = document.querySelectorAll('.fr-card');
        if (cards.length > 0) {
          window.scrollTo({ top: target, behavior: 'auto' });
          clearInterval(interval);
        }
      }, 20);
    } else if (savedScrollPos?.scrollTo === 'info-banner') {
      let attempts = 0;
      const interval = setInterval(() => {
        attempts++;
        const banner = document.getElementById('info-banner');
        if (banner) {
          const headerOffset = 80;
          const top = banner.getBoundingClientRect().top + window.scrollY - headerOffset;
          window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
          clearInterval(interval);
        } else if (attempts > 50) {
          clearInterval(interval);
        }
      }, 20);
    } else if (savedScrollPos?.scrollTo === 'search-filters') {
      let attempts = 0;
      const interval = setInterval(() => {
        attempts++;
        const el = document.getElementById('search-filters');
        if (el) {
          const headerOffset = 80;
          const top = el.getBoundingClientRect().top + window.scrollY - headerOffset;
          window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
          clearInterval(interval);
        } else if (attempts > 50) {
          clearInterval(interval);
        }
      }, 20);
    }
  }


  @HostListener('document:keydown.escape')
  onEscapePress(): void {
    const activeEl = document.activeElement;
    const panel = activeEl?.closest('.dropdown-panel');
    this.closeAllDropdowns();
    if (panel) {
      const btn = panel.parentElement?.querySelector<HTMLElement>('.dropdown-btn');
      if (btn) btn.focus();
    }
  }

  ngOnDestroy(): void {
    if (this.filterSub) this.filterSub.unsubscribe();
	document.removeEventListener('click', this.handleClickOutside.bind(this));
    this.stopSequentialLoading();
  }

  /* ------------------- Dropdown logic ------------------- */
  handleClickOutside(event: MouseEvent): void {
    const target = event.target as HTMLElement;

    // Si on clique dans un dropdown → ne rien faire
    if (target.closest('.dropdown-filter')) return;

    // Sinon → fermer
    this.closeAllDropdowns();
  }

  toggleDropdown(panel: string): void {
    const isOpening = !(this as any)[panel];

    this.closeAllDropdowns();

    if (isOpening) {
      (this as any)[panel] = true;

      setTimeout(() => {
        const openPanel = document.querySelector<HTMLElement>('.dropdown-panel');
        if (!openPanel) return;
        const input = openPanel.querySelector<HTMLElement>('input.search-input, input[type="checkbox"]');
        if (input) input.focus();
      });
    }
  }
  
  filteredOptions(list: string[], search: string): string[] {
    if (!search) return list;
    return list.filter(opt =>
      opt.toLowerCase().includes(search.toLowerCase())
    );
  }

//  selectSingle(filterName: string, value: string): void {
//    (this as any)[filterName] = value;
//    this.onFilterChange();
//  }

resetFilter(filterName: MultiFilterKey) {
  this[filterName] = [] as any;
  this.onFilterChange();
}

  /* ------------------- Filters ------------------- */
  onFilterChange(): void {
    if (!this.applyingSavedFilter) {
      this.activeSavedFilterId = null;
      this.isSearchSaved = false;
      this.showDashboardLink = false;
    }
    // Sauvegarder les filtres
		this.searchFiltersService.save({
		  query: this.query,
		  discipline: this.discipline,
		  localisation: this.localisation,
		  laboratoire: this.laboratoire,
		  ecole: this.ecole,
		  defisSociete: this.defisSociete,
		  ecoleDoctoraleNumero: this.ecoleDoctoraleNumero,
		  etablissementRor: this.etablissementRor,
		  typeProposition: this.activeFilter,
		  sortField: this.sortField,
		  sortDirection: this.sortDirection,
		  annee: this.annee,
		  showMoreFilters: this.showMoreFilters,
		  masquerSujetsAttribues: this.masquerSujetsAttribues,
		  statutSujet: this.statutSujet,
		  albertSearchQuery: this.albertSearchQuery,
		  useAlbert: this.useAlbert,
		  isAlbertSearchActive: this.isAlbertSearchActive,
		  albertScores: this.albertScores,
		  albertMatchedTypes: this.albertMatchedTypes,
		  albertSuggestedKeywords: this.albertSuggestedKeywords,
		  scalewayQuery: this.scalewayQuery,
		  useScaleway: this.useScaleway,
		  isScalewayActive: this.isScalewayActive,
		  scalewayScores: this.scalewayScores,
		  scalewayVectorScores: this.scalewayVectorScores,
		  scalewayRelevanceLevels: this.scalewayRelevanceLevels,
		  scalewayMatchedTypes: this.scalewayMatchedTypes,
		  page: this.currentPage,
		  editingFilterId: this.editingFilterId
		});

	// ⚠️ Ne pas déclencher filterChanges$ pendant le chargement initial
	if (!this.isInitialLoad) {
	  this.filterChanges$.next();
	}
	
  }


  private loadFilterOptions(): void {
    this.filterService.getAllOptions().subscribe({
      next: (data: AllFilterOptions) => {
        this.disciplineOpts = data.discipline;
        this.localisationOpts = data.localisation;
        this.laboratoireOpts = data.laboratoire;
        this.ecoleOpts = data.ecole;
        this.defisSocieteOpts = data.defisSociete;
      },
      error: err => console.error('Erreur lors du chargement des filtres', err)
    });
  }

  private buildActiveFilters(): Record<string, string> {
    const active: Record<string, string> = {};

	if (this.discipline.length > 0) active['discipline'] = this.discipline.join(';');
    if (this.localisation.length > 0) active['localisation'] = this.localisation.join(';');
    if (this.laboratoire.length > 0) active['laboratoire'] = this.laboratoire.join(';');
    if (this.ecole.length > 0) active['ecole'] = this.ecole.join(';');
    if (this.defisSociete.length > 0) active['defisSociete'] = this.defisSociete.join(';');
	if (this.annee.length > 0) active['annee'] = this.annee.join(';');
	if (this.masquerSujetsAttribues) active['masquerSujetsAttribues'] = 'true';
	if (this.ecoleDoctoraleNumero) {
	  active['ecoleDoctoraleNumero'] = this.ecoleDoctoraleNumero;
	}
	if (this.etablissementRor) {
	  active['etablissementRor'] = this.etablissementRor;
	}


    if (this.query?.trim()) active['query'] = this.query.trim();
	
	// AJOUT : filtre typeProposition
	if (this.activeFilter === 'thesis') {
	  active['typeProposition'] = 'proposition';
	} else if (this.activeFilter === 'supervision') {
	  active['typeProposition'] = 'offre';
	}
	
	active['sortField'] = this.sortField;
	active['sortDirection'] = this.sortDirection;
	active['statutSujet'] = this.statutSujet;

    return active;
  }

  /* ------------------- Search ------------------- */
  onSearch(page: number = 0): void {
    const activeFilters = this.buildActiveFilters();

    this.isAlbertSearchActive = false;
    this.isScalewayActive = false;
    this.sortField = 'dateMiseEnLigne';
    this.propositionService.search(activeFilters, page, this.pageSize).subscribe({
      next: data => {
        this.results = data.content;
        this.currentPage = data.number;
        this.totalPages = data.totalPages;
        this.totalResults = data.totalElements;
		
		// Mettre à jour la page dans le storage
		this.searchFiltersService.save({
		  query: this.query,
		  discipline: this.discipline,
		  localisation: this.localisation,
		  laboratoire: this.laboratoire,
		  ecole: this.ecole,
		  defisSociete: this.defisSociete,
		  ecoleDoctoraleNumero: this.ecoleDoctoraleNumero,
		  etablissementRor: this.etablissementRor,
		  typeProposition: this.activeFilter,
		  sortField: this.sortField,
		  sortDirection: this.sortDirection,
		  annee: this.annee,
		  masquerSujetsAttribues: this.masquerSujetsAttribues,
		  statutSujet: this.statutSujet,
		  page: this.currentPage
		});
      },
      error: err => console.error('❌ Erreur lors de la recherche :', err)
    });
  }

  /** Active/désactive la recherche IA */
  toggleAlbert(): void {
    if (!this.useAlbert) {
      this.isAlbertSearchActive = false;
      this.albertSearchQuery = '';
      this.albertScores = {};
      this.albertMatchedTypes = {};
      this.albertSuggestedKeywords = [];
      this.results = [];
      this.totalResults = 0;
    }
    this.onFilterChange();
  }

  toggleScaleway(): void {
    if (!this.useScaleway) {
      this.isScalewayActive = false;
      this.scalewayQuery = '';
      this.scalewayScores = {};
      this.scalewayVectorScores = {};
      this.scalewayRelevanceLevels = {};
      this.scalewayMatchedTypes = {};
      this.scalewayResultsTresPertinent = [];
      this.scalewayResultsOther = [];
      this.showAmbigueMessage = false;
      this.showAmbigueTooMany = false;
      this.results = [];
      this.totalResults = 0;
    }
    this.onFilterChange();
  }

  /**
   * Recherche sémantique via Albert, retourne les sujets sous forme de cards enrichies
   * avec scores, types d'intention et mots-clés suggérés.
   */
  onAlbertSearchPropositions(): void {
    const q = this.albertSearchQuery.trim();
    if (!q) return;

    this.isAlbertLoading = true;
    this.isAlbertSearchActive = true;
    this.isScalewayActive = false;
    this.sortField = 'relevance';
    this.albertSuggestedKeywords = [];
    this.albertScores = {};
    this.albertMatchedTypes = {};
    this.aiMessage = null;

    const url = `${environment.apiUrl}/albert/propositions?query=${encodeURIComponent(q)}&useSql=${this.useSql}`;

    fetch(url)
      .then(res => {
        if (!res.ok) throw new Error('Erreur HTTP ' + res.status);
        return res.json();
      })
      .then(data => {
        this.isAlbertLoading = false;

        // Stocker la réponse brute complète
        this.albertResponseData = data;

        // Pagination côté frontend sur les résultats Albert
        const allResults = data.results || [];
        this.totalResults = data.totalResults || allResults.length;
        this.totalPages = Math.max(1, Math.ceil(allResults.length / this.pageSize));
        this.currentPage = 0;
        this.results = allResults.slice(0, this.pageSize);

        // Scores et types d'intention
        if (data.scores) {
          this.albertScores = data.scores;
        }
        if (data.matchedTypes) {
          this.albertMatchedTypes = data.matchedTypes;
        }

        // Mots-clés suggérés
        this.albertSuggestedKeywords = data.suggestedKeywords || [];

        // Message d'indisponibilité Albert
        this.aiMessage = data.aiMessage || null;

        // Sauvegarder l'état Albert dans la session
        this.searchFiltersService.save({
          query: '',
          discipline: this.discipline,
          localisation: this.localisation,
          laboratoire: this.laboratoire,
          ecole: this.ecole,
          defisSociete: this.defisSociete,
          annee: this.annee,
          ecoleDoctoraleNumero: this.ecoleDoctoraleNumero,
          etablissementRor: this.etablissementRor,
          typeProposition: this.activeFilter,
          sortField: this.sortField,
          sortDirection: this.sortDirection,
          showMoreFilters: this.showMoreFilters,
          masquerSujetsAttribues: this.masquerSujetsAttribues,
          albertSearchQuery: this.albertSearchQuery,
          useAlbert: this.useAlbert,
          isAlbertSearchActive: this.isAlbertSearchActive,
          albertScores: this.albertScores,
          albertMatchedTypes: this.albertMatchedTypes,
          albertSuggestedKeywords: this.albertSuggestedKeywords,
          scrollPosition: 0
        });
      })
      .catch(err => {
        console.error(err);
        this.isAlbertLoading = false;
        this.isAlbertSearchActive = false;
        this.results = [];
        this.totalResults = 0;
        this.aiMessage = 'error';
      });
  }

  /* ------------------- Pagination ------------------- */
  goToPage(page: number): void {
    if (page >= 0 && page < this.totalPages) {
      if (this.isAlbertSearchActive && this.albertResponseData) {
        const allResults = this.albertResponseData.results || [];
        this.currentPage = page;
        this.results = allResults.slice(page * this.pageSize, (page + 1) * this.pageSize);
      } else if (this.isScalewayActive && this.scalewayResponseData) {
        const allResults = this.scalewayResponseData.results || [];
        this.currentPage = page;
        this.results = allResults.slice(page * this.pageSize, (page + 1) * this.pageSize);
      } else {
        this.onSearch(page);
      }
      const el = document.getElementById('results-count');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
        el.focus();
      }
    }
  }

  getPagesAround(): number[] {
    const start = Math.max(1, this.currentPage - 2);
    const end = Math.min(this.totalPages - 2, this.currentPage + 2);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }

  /* ------------------- Header search ------------------- */
  onSearchForHeader(event: Event): void {
    event.preventDefault();
    const input = (event.target as HTMLFormElement)
      .querySelector<HTMLInputElement>('#search');
    const query = input?.value.trim();

    if (query) {
      this.router.navigate(['/recherche'], { queryParams: { q: query } });
    }
  }

  /* ------------------- UI helpers ------------------- */
  toggleFilters(): void {
    this.showMoreFilters = !this.showMoreFilters;
  }
  
  private urlParamMap: Record<string, string> = {
    ecoleDoctoraleNumero: 'ecoledoctorale',
    etablissementRor: 'etablissementror'
  };

  removeFilter(filterName: keyof Search): void {
    // 1) Supprimer la valeur du filtre
    (this as any)[filterName] = '';

    // 2) Trouver le nom du paramètre dans l’URL
    const urlParam = this.urlParamMap[filterName] || filterName;

    // 3) Mettre à jour l’URL
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [urlParam]: null },
      queryParamsHandling: 'merge'
    });

    // 4) Relancer la recherche
    this.onFilterChange();
  }


  /* ------------------- Image helpers ------------------- */
  getEntries(motsCles: Record<string, string> | null): [string, string][] {
    return motsCles ? Object.entries(motsCles) : [];
  }

  getResumeOrFallback(thesis: any, maxWords = 30): string {
    let text = thesis?.resume || thesis?.objectif || thesis?.context || '';
    if (!text) return '';

    const words = text.split(/\s+/);
    return words.length > maxWords
      ? words.slice(0, maxWords).join(' ') + ' …'
      : text;
  }

  getImageForThesis(thesis: any): string {
    const oddMapping: Record<string, string> = {
      "Eau propre et assainissement": "ODD-6-eau-assainissement.jpg",
      "Consommation et production responsables": "ODD-12-consomation-responsable.jpg",
      "Mesures relatives à la lutte contre les changements climatiques": "ODD-13-changements-climatiques.jpg",
      "Bonne santé et bien-être": "ODD-3-sante.jpg",
      "Inégalités réduites": "ODD-10-inegalites-reduites.jpg",
      "Égalité entre les sexes": "ODD-5-egalite.jpg",
      "Industrie, innovation et infrastructure": "ODD-9-Industrie, innovation-et-infrastructure.jpg",
      "Éducation de qualité": "ODD-4-education.jpg",
      "Vie aquatique": "ODD-14-vie-aquatique.jpg",
      "Villes et communautés durables": "ODD-11-villes-durables.jpg",
      "Vie terrestre": "ODD-15-vie-terrestre.jpg",
      "Partenariats pour la réalisation des objectifs": "ODD-17-partenariats.jpg",
      "Énergie propre et d'un coût abordable": "ODD-7-energie-propre.jpg"
    };

    const impactMapping: Record<string, string> = {
      "Santé": "DS-1-Sante.jpg",
      "Culture, créativité, société": "DI-2-culture-creativite-societe.jpg",
      "Sécurité civile pour la société": "DS-3-Securite_civile.jpg",
      "Numérique, industrie, espace": "DI-4-numerique-industrie-espace.jpg",
      "Climat, énergie, mobilité": "DI-5-climat-energie-mobilite.jpg",
      "Alimentation, bioéconomie, ressources naturelles, agriculture et environnement":
        "DI-6-alimentation-bioeconomie.jpg"
    };

    const specialiteMapping: { key: string; file: string }[] = [
      { key: "Mathématique", file: "DS-1-mathematiques.jpg" },
      { key: "Physique", file: "DS-2-physique.jpg" },
      { key: "Sciences de la Terre et de l'Univers, Espace", file: "DS-3-terre-univers-espace.jpg" },
      { key: "Chimie", file: "DS-4-chimie.jpg" },
      { key: "éducation", file: "DS-6-Sciences-humaines-et-humanite.jpg" },
      { key: "sociale", file: "DS-6-Sciences humaines-et-humanite.jpg" },
      { key: "Agronomie", file: "DS-10-agronomique-ecologiques.jpg" },
      { key: "Ecologie", file: "DS-10-agronomique-ecologiques.jpg" },
      { key: "Biologie", file: "DS-5-biologie-medcine.jpg" }
    ];

    const odd = thesis.objectifsDeveloppementDurableListe?.[0];
    if (odd && oddMapping[odd]) {
      return `assets/images/odd/${oddMapping[odd]}`;
    }

    const impact = thesis.domainesImpactListe?.[0];
    if (impact && impactMapping[impact]) {
      return `assets/images/domaine_thematique/${impactMapping[impact]}`;
    }

    const specialite = thesis.specialite ?? "";
    for (const entry of specialiteMapping) {
      if (specialite.includes(entry.key)) {
        return `assets/images/domaine_scientifique/${entry.file}`;
      }
    }

    return "assets/images/default.jpg";
  }

  getFirstDomaine(thesis: { domainesImpactListe: string[] | null }): string | null {
    return thesis.domainesImpactListe?.[0] ?? null;
  }

  getFirstDomaineWithMaxLength(thesis: { domainesImpactListe: string[] | null }, maxLength = 60): string | null {
    const domaine = thesis.domainesImpactListe?.[0];
    if (!domaine) return null;

    // 🔥 Traduction FR → EN si nécessaire
    const label = this.getDomaineLabel(domaine);

    // 🔥 Coupe propre
    return label.length > maxLength ? label.slice(0, maxLength) + '…' : label;
  }

  
  getDomaineLabel(domaine: string): string {
    if (this.translate.currentLang === 'en') {
      return this.defisSocieteTranslations[domaine] || domaine;
    }
    return domaine;
  }
  
  getTranslatedValue(value: string): string {
    if (this.translate.currentLang !== 'en') {
      return value; // FR → on garde tel quel
    }

    // 🔥 Ordre de priorité : discipline → défis de société
    return (
      this.disciplineTranslations[value] ||
      this.defisSocieteTranslations[value] ||
      value // fallback FR
    );
  }
  
  getSpecialiteLabel(value: string): string {
    return this.getTranslatedValue(value);
  }
  
  getSpecialiteLabelWithMaxLength(value: string | null, maxLength = 60): string {
    if (!value) return '';

	const translated = value;
	// const translated = this.getTranslatedValue(value);
    return translated.length > maxLength ? translated.slice(0, maxLength) + '…' : translated;
  }


  closeAllDropdowns(): void {
    this.disciplineOpen = false;
    this.defisSocieteOpen = false;
    this.localisationOpen = false;
    this.laboratoireOpen = false;
    this.ecoleOpen = false;
	this.anneeOpen = false;
	this.sortOpen = false;

  }
  
  goToDetail(id: number): void {
    const selection = window.getSelection();
    if (selection && selection.toString().length > 0) {
      return; // l'utilisateur sélectionne du texte → ne pas naviguer
    }
	
	// Sauvegarder la position actuelle du scroll pour pouvoir y revenir après consultation du détail
	const pos = window.scrollY;
	const savedState = this.searchFiltersService.load() || {};

	this.searchFiltersService.save({
	  ...savedState,
	  scrollPosition: pos,
	  showMoreFilters: this.showMoreFilters
	});

    this.router.navigate(['/proposition'], { queryParams: { id } });
  }

  limitWords(text: string | null, maxWords: number): string {
    if (!text) return '';
    const words = text.split(/\s+/);
    return words.length > maxWords
      ? words.slice(0, maxWords).join(' ') + '…'
      : text;
  }
  
  cleanVille(ville: string | null): string {
    if (!ville) return '';

    // Normalisation pour ignorer la casse
    const lower = ville.toLowerCase();

    // Si "cedex" est présent, on coupe avant
    if (lower.includes('cedex')) {
      return ville.substring(0, lower.indexOf('cedex')).trim();
    }

    return ville;
  }
  
  scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  getThesisTitle(thesis: any): string {
    const lang = this.translate.currentLang;

    if (lang === 'en') {
      // Si la version anglaise existe, on l'utilise
      if (thesis.theseTitreAnglais && thesis.theseTitreAnglais.trim() !== '') {
        return thesis.theseTitreAnglais;
      }
    }

    // Sinon fallback sur la version française
    return thesis.theseTitre || 'sans titre';
  }
  
  getLocalizedResume(thesis: any, maxWords = 30): string {
    const lang = this.translate.currentLang;

    // Si la langue est EN et que resumeAnglais existe → on l'utilise
    if (lang === 'en' && thesis?.resumeAnglais && thesis.resumeAnglais.trim() !== '') {
      const words = thesis.resumeAnglais.split(/\s+/);
      return words.length > maxWords
        ? words.slice(0, maxWords).join(' ') + ' …'
        : thesis.resumeAnglais;
    }

    // Sinon fallback sur la version FR existante
    return this.getResumeOrFallback(thesis, maxWords);
  }
  
  getLocalizedKeywords(thesis: any): [string, string][] {
    const lang = this.translate.currentLang;

    // Si la langue est EN et que motsClesAnglais existe → on l'utilise
    if (
      lang === 'en' &&
      thesis?.motsClesAnglais &&
      Object.keys(thesis.motsClesAnglais).length > 0
    ) {
      return this.getEntries(thesis.motsClesAnglais);
    }

    // Sinon fallback sur la version FR
    return this.getEntries(thesis.motsCles);
  }

  getDisciplineLabel(opt: string): string {
    if (this.translate.currentLang === 'en') {
      return this.disciplineTranslations[opt] || opt;
    }
    return opt;
  }
  
  getDefisSocieteLabel(opt: string): string {
    if (this.translate.currentLang === 'en') {
      return this.defisSocieteTranslations[opt] || opt;
    }
    return opt;
  }
  
  setFilter(filter: 'all' | 'thesis' | 'supervision') {
    this.activeFilter = filter;
    this.onFilterChange();
  }

  /** Ticket 235 (bloc 4) : Actifs / Inactifs / Tous. */
  setStatutSujet(statut: 'actifs' | 'inactifs' | 'tous') {
    this.statutSujet = statut;
    this.onFilterChange();
  }

  /** Supprime le filtre statut de la liste des filtres actifs (retour au défaut « actifs »). */
  removeStatutSujet() {
    this.statutSujet = 'actifs';
    this.onFilterChange();
  }
  
  setSortDirection(dir: 'ASC' | 'DESC') {
    this.sortDirection = dir;
    this.onFilterChange();
  }
  
  setSortField(field: 'dateMiseEnLigne' | 'dateLimiteCandidature' | 'relevance') {
    this.sortField = field as any;
    this.sortOpen = false;
    if (field === 'relevance') {
      this.sortDirection = 'DESC';
    }
    this.onFilterChange();
  }

  
  toggleSortDirection() {
    this.sortDirection = this.sortDirection === 'ASC' ? 'DESC' : 'ASC';
    this.onFilterChange();
  }
  
  generateYearsOld(): string[] {
    const current = new Date().getFullYear();
    const years: string[] = [];
    for (let y = current; y >= current - 1; y--) {
      years.push(String(y));
    }
    return years;
  }
  
  generateYears(): string[] {
    const current = new Date().getFullYear();

    // On veut N-1, N, N+1
    const years = [current - 1, current, current + 1];

    return years.map(y => String(y));
  }
  
  formatAcademicYear(year: string): string {
    const y = Number(year);
    return `${y}/${y + 1}`;
  }
  
  toggleMulti(filterName: MultiFilterKey, value: string) {
	const list = this[filterName] as string[];

	if (list.includes(value)) {
	  this[filterName] = list.filter(v => v !== value) as any;
	} else {
	  this[filterName] = [...list, value] as any;
	}

	this.onFilterChange();

  }
  
  getFilterLabelList(
    list: string[],
    type: 'discipline' | 'defisSociete' | 'localisation' | 'laboratoire' | 'ecole' | 'annee'
  ): string {

    if (!list || list.length === 0) return '';

    const label = this.getFilterTitle(type);

    // Fonction utilitaire : limite à 4 mots
    const truncateWords = (text: string, maxWords = 4): string => {
      const words = text.split(/\s+/);
      if (words.length <= maxWords) return text;
      return words.slice(0, maxWords).join(' ') + '…';
    };

    // 1 seul élément → badge avec libellé tronqué
    if (list.length === 1) {
      const first = this.getSingleLabel(list[0], type);
      const truncated = truncateWords(first, 4);
      return `
        ${label}
        <span class="filter-count-badge filter-single-badge">${truncated}</span>
      `;
    }

    // Plusieurs éléments → badge +X
    return `
      ${label}
      <span class="filter-count-badge">+${list.length}</span>
    `;
  }


  getFilterTitle(type: string): string {
    switch (type) {
      case 'discipline': return this.translate.instant('FILTERS.DISCIPLINE');
      case 'defisSociete': return this.translate.instant('FILTERS.DEFIS');
      case 'localisation': return this.translate.instant('FILTERS.LOCALISATION');
      case 'laboratoire': return this.translate.instant('FILTERS.LABO');
      case 'ecole': return this.translate.instant('FILTERS.ECOLE');
      case 'annee': return this.translate.instant('FILTERS.ANNEE');
      default: return '';
    }
  }

  private getSingleLabel(value: string, type: string): string {
    switch (type) {
      case 'discipline': return this.getDisciplineLabel(value);
      case 'defisSociete': return this.getDefisSocieteLabel(value);
      case 'annee': return this.formatAcademicYear(value);
      default: return value;
    }
  }

  removeValue(filterName: MultiFilterKey, value: string) {
    const list = this[filterName] as string[];
    this[filterName] = list.filter(v => v !== value) as any;
    this.onFilterChange();
  }
  
  toggleSelectAll(filterName: MultiFilterKey, options: string[]) {
    const current = this[filterName] as string[];

    // Si tout est déjà sélectionné → on vide
    if (current.length === options.length) {
      this[filterName] = [] as any;
    } 
    // Sinon → on sélectionne tout
    else {
      this[filterName] = [...options] as any;
    }

    this.onFilterChange();
  }
  
  resetAllFilters(): void {
    this.query = '';

    this.discipline = [];
    this.localisation = [];
    this.laboratoire = [];
    this.ecole = [];
    this.defisSociete = [];
    this.annee = [];

    this.ecoleDoctoraleNumero = '';
    this.etablissementRor = '';

    this.activeFilter = 'all';
    this.activeSavedFilterId = null;
    this.isSearchSaved = false;
    this.showDashboardLink = false;
    this.sortField = 'dateMiseEnLigne';
    this.sortDirection = 'DESC';

    this.showMoreFilters = false;
    this.masquerSujetsAttribues = false;
    this.statutSujet = 'actifs';

    this.currentPage = 0;

    this.albertSearchQuery = '';
    this.useAlbert = false;
    this.isAlbertSearchActive = false;
    this.isAlbertLoading = false;
    this.albertScores = {};
    this.albertMatchedTypes = {};
    this.albertSuggestedKeywords = [];

    this.scalewayQuery = '';
    this.isScalewayActive = false;
    this.isScalewayLoading = false;
    this.scalewayScores = {};
    this.scalewayVectorScores = {};
    this.scalewayRelevanceLevels = {};
    this.scalewayMatchedTypes = {};
    this.scalewayResultsTresPertinent = [];
    this.scalewayResultsOther = [];
    this.scalewayResponseData = null;
    this.locationNotMatched = false;
    this.locationMatchedMap = {};
    this.fundingMatchedMap = {};
    this.intents = {};

    // Fermer tous les dropdowns
    this.closeAllDropdowns();

    // Sauvegarder l’état vide
    this.searchFiltersService.save({
      query: '',
      discipline: [],
      localisation: [],
      laboratoire: [],
      ecole: [],
      defisSociete: [],
      annee: [],
      ecoleDoctoraleNumero: '',
      etablissementRor: '',
      typeProposition: 'all',
      sortField: 'dateMiseEnLigne',
      sortDirection: 'DESC',
      showMoreFilters: false,
      masquerSujetsAttribues: false,
      statutSujet: 'actifs',
      albertSearchQuery: '',
      useAlbert: false,
      isAlbertSearchActive: false,
      page: 0,
      scrollPosition: 0
    });

    // Relancer la recherche
    this.onSearch(0);
  }
  
  /* ------------------- Filtres enregistrés (candidat connecté) ------------------- */
  isCandidateConnected(): boolean {
    const isLoggedIn = typeof this.authService.isLoggedIn === 'function'
      ? this.authService.isLoggedIn()
      : !!this.authService.isLoggedIn;
    const currentUser = typeof this.authService.currentUser === 'function'
      ? this.authService.currentUser()
      : this.authService.currentUser;
    return !!isLoggedIn && (currentUser as any)?.role === 'CANDIDAT';
  }

  isCandidate(): boolean {
    return this.isCandidateConnected();
  }

  private buildCurrentFiltersSnapshot(): any {
    return {
      query: this.query,
      discipline: this.discipline,
      localisation: this.localisation,
      laboratoire: this.laboratoire,
      ecole: this.ecole,
      defisSociete: this.defisSociete,
      ecoleDoctoraleNumero: this.ecoleDoctoraleNumero,
      etablissementRor: this.etablissementRor,
      typeProposition: this.activeFilter,
      sortField: this.sortField,
      sortDirection: this.sortDirection,
      annee: this.annee,
      showMoreFilters: this.showMoreFilters,
      masquerSujetsAttribues: this.masquerSujetsAttribues,
      statutSujet: this.statutSujet,
      albertSearchQuery: this.albertSearchQuery,
      useAlbert: this.useAlbert,
      isAlbertSearchActive: this.isAlbertSearchActive,
      albertScores: this.albertScores,
      albertMatchedTypes: this.albertMatchedTypes,
      albertSuggestedKeywords: this.albertSuggestedKeywords,
      scalewayQuery: this.scalewayQuery,
      useScaleway: this.useScaleway,
      isScalewayActive: this.isScalewayActive,
      scalewayScores: this.scalewayScores,
      scalewayVectorScores: this.scalewayVectorScores,
      scalewayRelevanceLevels: this.scalewayRelevanceLevels,
      scalewayMatchedTypes: this.scalewayMatchedTypes,
      page: this.currentPage,
    };
  }

  saveCurrentFilters(name?: string): SavedSearchFilter | null {
    if (!this.isCandidateConnected()) return null;

    const filterName = (name ?? '').trim() || this.generateSearchName();
    if (!filterName) return null;

    const snapshot = this.buildCurrentFiltersSnapshot();
    const saved = this.searchFiltersService.saveNamedFilter(filterName, snapshot);

    if (this.editingFilterId) {
      const idx = this.savedFilters.findIndex(sf => sf.id === this.editingFilterId);
      if (idx >= 0) {
        this.savedFilters[idx] = { ...this.savedFilters[idx], name: filterName, filters: snapshot };
        this.savedFilters = [...this.savedFilters];
      } else {
        this.savedFilters = [...this.savedFilters, saved];
      }
    } else {
      this.savedFilters = [...this.savedFilters, saved];
      this.editingFilterId = saved.id;
      this.activeSavedFilterId = saved.id;
    }

    this.savedFilterName = '';
    this.showSaveFilterPrompt = false;
    this.isSearchSaved = true;
    this.showDashboardLink = true;

    // Persistance en base de données pour le candidat connecté
    if (this.isCandidateConnected()) {
      const reload = () => {
        this.candidatService.getFiltresRecherche().subscribe({
          next: (list: any[]) => {
            this.savedFilters = (list || []).map((sf: any) => ({
              id: sf.id,
              name: sf.nom ?? sf.name,
              filters: sf.filtres ?? sf.filters,
              createdAt: sf.dateCreation ? new Date(sf.dateCreation).getTime() : Date.now(),
            })) as SavedSearchFilter[];
            if (this.editingFilterId) {
              this.activeSavedFilterId = this.editingFilterId;
            }
          }
        });
      };

      if (this.editingFilterId && !String(this.editingFilterId).startsWith('sf_')) {
        this.candidatService.updateFiltreRecherche(this.editingFilterId, { nom: filterName, filtres: snapshot }).subscribe({
          next: (sf: any) => {
            this.editingFilterId = sf?.id ?? this.editingFilterId;
            this.activeSavedFilterId = this.editingFilterId;
            reload();
          },
          error: () => {}
        });
      } else {
        this.candidatService.createFiltreRecherche({ nom: filterName, filtres: snapshot }).subscribe({
          next: (sf: any) => {
            this.editingFilterId = sf?.id ?? this.editingFilterId;
            this.activeSavedFilterId = this.editingFilterId;
            reload();
          },
          error: () => {}
        });
      }
    }

    return saved;
  }

  saveFilters(name?: string): SavedSearchFilter | null {
    return this.saveCurrentFilters(name);
  }

  saveFilter(name?: string): SavedSearchFilter | null {
    return this.saveCurrentFilters(name);
  }

  enregistrerFiltres(name?: string): SavedSearchFilter | null {
    return this.saveCurrentFilters(name);
  }

  sauvegarderFiltres(name?: string): SavedSearchFilter | null {
    return this.saveCurrentFilters(name);
  }

  saveFiltersAs(name?: string): SavedSearchFilter | null {
    return this.saveCurrentFilters(name);
  }

  saveNamedFilters(name?: string): SavedSearchFilter | null {
    return this.saveCurrentFilters(name);
  }

  addNamedFilter(name?: string): SavedSearchFilter | null {
    return this.saveCurrentFilters(name);
  }

  openSaveFilterPrompt(): void {
    this.showSaveFilterPrompt = true;
  }

  closeSaveFilterPrompt(): void {
    this.showSaveFilterPrompt = false;
    this.savedFilterName = '';
  }

  confirmSaveFilter(): void {
    this.saveCurrentFilters(this.savedFilterName);
  }

  applySavedFilter(saved: SavedSearchFilter | any): void {
    const filters = (saved && saved.filters) ? saved.filters : (this.searchFiltersService.applySavedFilter(saved) || saved);
    if (!filters) return;

    this.applyingSavedFilter = true;
    this.activeSavedFilterId = (saved && saved.id) ? saved.id : null;
    this.editingFilterId = (saved && saved.id) ? saved.id : null;
    this.isSearchSaved = true;
    this.showDashboardLink = false;

    this.query = filters.query || '';
    this.discipline = Array.isArray(filters.discipline) ? filters.discipline : [];
    this.localisation = Array.isArray(filters.localisation) ? filters.localisation : [];
    this.laboratoire = Array.isArray(filters.laboratoire) ? filters.laboratoire : [];
    this.ecole = Array.isArray(filters.ecole) ? filters.ecole : [];
    this.defisSociete = Array.isArray(filters.defisSociete) ? filters.defisSociete : [];
    this.annee = Array.isArray(filters.annee) ? filters.annee : [];
    this.ecoleDoctoraleNumero = filters.ecoleDoctoraleNumero || '';
    this.etablissementRor = filters.etablissementRor || '';
    this.activeFilter = filters.typeProposition || this.activeFilter;
    this.sortField = filters.sortField || this.sortField;
    this.sortDirection = filters.sortDirection || this.sortDirection;
    this.showMoreFilters = filters.showMoreFilters ?? this.showMoreFilters;
    this.masquerSujetsAttribues = filters.masquerSujetsAttribues ?? false;
    this.statutSujet = filters.statutSujet || 'actifs';
    this.albertSearchQuery = filters.albertSearchQuery || '';
    this.useAlbert = filters.useAlbert || false;
    this.isAlbertSearchActive = filters.isAlbertSearchActive || false;
    this.albertScores = filters.albertScores || {};
    this.albertMatchedTypes = filters.albertMatchedTypes || {};
    this.albertSuggestedKeywords = filters.albertSuggestedKeywords || [];
    this.scalewayQuery = filters.scalewayQuery || '';
    this.useScaleway = filters.useScaleway || false;
    this.isScalewayActive = filters.isScalewayActive || false;
    this.scalewayScores = filters.scalewayScores || {};
    this.scalewayVectorScores = filters.scalewayVectorScores || {};
    this.scalewayRelevanceLevels = filters.scalewayRelevanceLevels || {};
    this.scalewayMatchedTypes = filters.scalewayMatchedTypes || {};
    this.currentPage = filters.page ?? this.currentPage;

    this.onFilterChange();
    this.applyingSavedFilter = false;
  }

  loadSavedFilter(saved: SavedSearchFilter | any): void {
    this.applySavedFilter(saved);
  }

  onSavedFilterSelect(event: Event): void {
    const id = (event.target as HTMLSelectElement)?.value;
    if (!id) return;
    const saved = this.savedFilters.find(sf => sf.id === id);
    if (saved) this.applySavedFilter(saved);
  }

  showDeleteConfirm = false;
  filterToDelete: SavedSearchFilter | string | null = null;

  toggleAlerte(sf: SavedSearchFilter, event?: Event): void {
    if (event) event.stopPropagation();
    const newActive = !sf.alerteActive;
    const frequence = newActive ? (sf.frequenceAlerte || 'HEBDOMADAIRE') : null;
    this.candidatService.updateAlerteFiltreRecherche(sf.id, newActive, frequence || undefined).subscribe({
      next: (res: any) => {
        sf.alerteActive = res?.alerteActive ?? newActive;
        sf.frequenceAlerte = res?.frequenceAlerte ?? frequence;
        this.savedFilters = [...this.savedFilters];
      }
    });
  }

  changeFrequence(sf: SavedSearchFilter, event: Event): void {
    event.stopPropagation();
    const frequence = (event.target as HTMLSelectElement).value;
    this.candidatService.updateAlerteFiltreRecherche(sf.id, true, frequence).subscribe({
      next: (res: any) => {
        sf.alerteActive = res?.alerteActive ?? true;
        sf.frequenceAlerte = res?.frequenceAlerte ?? frequence;
        this.savedFilters = [...this.savedFilters];
      }
    });
  }

  deleteSavedFilter(saved: SavedSearchFilter | string): void {
    this.filterToDelete = saved;
    this.showDeleteConfirm = true;
  }

  cancelDeleteFilter(): void {
    this.showDeleteConfirm = false;
    this.filterToDelete = null;
  }

  confirmDeleteFilter(): void {
    const saved = this.filterToDelete;
    if (!saved) {
      this.cancelDeleteFilter();
      return;
    }

    const id = typeof saved === 'string' ? saved : (saved as any)?.id;
    this.searchFiltersService.removeSavedFilter(saved as any);
    this.savedFilters = this.savedFilters.filter(sf => {
      if (typeof saved === 'string') return sf.id !== saved && sf.name !== saved;
      return sf.id !== (saved as any)?.id && sf.name !== (saved as any)?.name;
    });

    if (this.isCandidateConnected() && id && !String(id).startsWith('sf_')) {
      this.candidatService.deleteFiltreRecherche(String(id)).subscribe({
        next: () => {
          this.candidatService.getFiltresRecherche().subscribe({
            next: (list: any[]) => {
              this.savedFilters = (list || []).map((sf: any) => ({
                id: sf.id,
                name: sf.nom ?? sf.name,
                filters: sf.filtres ?? sf.filters,
                createdAt: sf.dateCreation ? new Date(sf.dateCreation).getTime() : Date.now(),
              })) as SavedSearchFilter[];
            }
          });
        },
        error: () => {}
      });
    }

    this.cancelDeleteFilter();
  }

  removeSavedFilter(saved: SavedSearchFilter | string): void {
    this.deleteSavedFilter(saved);
  }

  getDeleteFilterName(): string {
    const saved = this.filterToDelete;
    if (!saved) return '';
    return typeof saved === 'string' ? saved : ((saved as any)?.name || '');
  }

  canSaveCurrentSearch(): boolean {
    return this.activeFiltersCount > 0 || this.activeFilter !== 'all';
  }

  private generateSearchName(): string {
    const q = (this.query || this.albertSearchQuery || this.scalewayQuery || '').trim();
    if (q) return q.slice(0, 60);
    if (this.discipline.length) return this.discipline[0];
    if (this.localisation.length) return this.localisation[0];
    if (this.laboratoire.length) return this.laboratoire[0];
    if (this.ecole.length) return this.ecole[0];
    if (this.defisSociete.length) return this.defisSociete[0];
    if (this.annee.length) return this.formatAcademicYear(this.annee[0]);
    if (this.activeFilter === 'thesis') return 'Thèses';
    if (this.activeFilter === 'supervision') return 'Encadrements';
    return 'Recherche';
  }

  goToDashboard(): void {
    this.router.navigate(['/tableau-de-bord-demandeur']);
  }

  getSavedFilterName(id: string | null): string {
    if (!id) return '';
    return this.savedFilters.find(sf => sf.id === id)?.name || '';
  }

  private syncActiveSavedFilter(): void {
    const current = this.buildCurrentFiltersSnapshot();
    const match = this.savedFilters.find(sf => this.savedFilterEquals(sf.filters, current));
    this.activeSavedFilterId = match ? match.id : null;
    this.isSearchSaved = !!match;
  }

  private savedFilterEquals(a: any, b: any): boolean {
    if (!a || !b) return false;
    const keys = ['query', 'discipline', 'localisation', 'laboratoire', 'ecole', 'defisSociete',
      'ecoleDoctoraleNumero', 'etablissementRor', 'typeProposition', 'sortField', 'sortDirection',
      'annee', 'showMoreFilters', 'masquerSujetsAttribues', 'statutSujet', 'albertSearchQuery', 'useAlbert', 'scalewayQuery', 'useScaleway'];
    return keys.every(k => JSON.stringify(a[k]) === JSON.stringify(b[k]));
  }

  get activeFiltersCount(): number {
    let count = 0;
    count += this.discipline.length;
    count += this.localisation.length;
    count += this.laboratoire.length;
    count += this.ecole.length;
    count += this.defisSociete.length;
    count += this.annee.length;
    if (this.ecoleDoctoraleNumero) count++;
    if (this.etablissementRor) count++;
    if (this.query.trim()) count++;
    if (this.albertSearchQuery.trim()) count++;
    if (this.scalewayQuery.trim()) count++;
    if (this.masquerSujetsAttribues) count++;
    if (this.statutSujet !== 'actifs') count++;
    return count;
  }
  
  onAlbertSearch(): void {
		if (!this.albertQuery.trim()) {
			this.albertResult = "Veuillez saisir une question.";
			return;
		}

		this.isAlbertLoading = true;
		this.albertResult = null;

		fetch(`${environment.apiUrl}/albert/search?query=${encodeURIComponent(this.albertQuery)}`)
			.then(res => {
				if (!res.ok) {
					throw new Error("Erreur HTTP " + res.status);
				}
				return res.json();
			})
			.then(data => {
				this.isAlbertLoading = false;
				this.albertResult = data.answer || "Aucun résultat trouvé dans les sujets de thèse.";
			})
			.catch(err => {
				console.error(err);
				this.isAlbertLoading = false;
				this.albertResult = "Erreur lors de l'interrogation d'Albert.";
			});
	}

  /** Formate le score en pourcentage lisible */
  formatScore(score: number): string {
    return Math.round(score * 100) + '%';
  }

  /** Retourne la classe CSS pour la couleur du badge de score */
  getScoreColor(score: number): string {
    if (score >= 0.8) return 'score-high';
    if (score >= 0.6) return 'score-medium';
    return 'score-low';
  }

  /** Libellé lisible du type d'intention */
  getMatchedTypeLabel(type: string | null): string {
    if (!type) return '';
    const labels: Record<string, string> = {
      'mots_cles': 'Mots-clés',
      'resume': 'Résumé',
      'contexte': 'Contexte',
      'objectif': 'Objectif',
      'titre': 'Titre',
      'profil': 'Profil recherché',
      'general': 'Contenu général'
    };
    return labels[type] || type;
  }

  getMatchedTypeIcon(type: string | null): string {
    if (!type) return 'fr-icon-information-line';
    const icons: Record<string, string> = {
      'mots_cles': 'fr-icon-price-tag-line',
      'resume': 'fr-icon-draft-line',
      'contexte': 'fr-icon-folder-2-line',
      'objectif': 'fr-icon-target-line',
      'titre': 'fr-icon-article-line',
      'profil': 'fr-icon-user-line',
      'general': 'fr-icon-information-line'
    };
    return icons[type] || 'fr-icon-information-line';
  }

  /** Wrapper helpers that handle null thesis.id for strict template type checking */
  hasAlbertScore(thesis: any): boolean {
    return thesis.id != null && this.albertScores[thesis.id] !== undefined;
  }
  getAlbertScore(thesis: any): number {
    return thesis.id != null ? (this.albertScores[thesis.id] ?? 0) : 0;
  }
  hasAlbertMatchedType(thesis: any): boolean {
    return thesis.id != null && this.albertMatchedTypes[thesis.id] != null;
  }
  getAlbertMatchedType(thesis: any): string | null {
    return thesis.id != null ? this.albertMatchedTypes[thesis.id] : null;
  }

  /** Ajoute un mot-clé suggéré à la recherche */
  addSuggestedKeyword(keyword: string): void {
    const currentQuery = this.query.trim();
    this.query = currentQuery ? currentQuery + ' ' + keyword : keyword;
    this.onFilterChange();
  }

  /** Appliquer un mot-clé suggest comme requête de recherche Albert */
  searchByKeyword(keyword: string): void {
    this.query = keyword;
    if (this.useAlbert) {
      this.onFilterChange();
    } else {
      this.onSearch(0);
    }
  }

  /* ------------------- Recherche vectorielle Scaleway ------------------- */

  startSequentialLoading(): void {
    this.loadingStep = 0;
    this.isScalewayLoading = true;
    this.activeIntentFilter = [];
    this.loadingInterval = setInterval(() => {
      if (this.loadingStep < 4) {
        this.loadingStep++;
      }
    }, 1200);
  }

  stopSequentialLoading(): void {
    if (this.loadingInterval != null) {
      clearInterval(this.loadingInterval);
      this.loadingInterval = null;
    }
    if (!this.useSequentialLoading) {
      this.isScalewayLoading = false;
      return;
    }
    const advance = () => {
      if (this.loadingStep < 4) {
        this.loadingStep++;
        setTimeout(advance, 350);
      } else {
        this.isScalewayLoading = false;
      }
    };
    advance();
  }

  getCoreMatchedCount(): number {
    return (this.scalewayResultsTresPertinent?.length ?? 0) + (this.scalewayResultsOther?.length ?? 0);
  }

  getLocationMatchedCount(): number {
    return this.scalewayResultsTresPertinent.filter(r => r?.id != null && this.locationMatchedMap[String(r.id)] === true).length;
  }

  getFundingMatchedCount(): number {
    return this.scalewayResultsTresPertinent.filter(r => r?.id != null && this.fundingMatchedMap[String(r.id)] === true).length;
  }

  getIntentCount(key: string): number {
    if (key === 'core') return this.getCoreMatchedCount();
    if (key === 'location') return this.getLocationMatchedCount();
    if (key === 'funding') return this.getFundingMatchedCount();
    return 0;
  }

  getFilteredScalewayResults(): any[] {
    if (this.activeIntentFilter.length === 0) return [];
    const allResults = [...this.scalewayResultsTresPertinent, ...this.scalewayResultsOther];
    return allResults.filter(r => {
      return this.matchesActiveIntentFilter(r);
    });
  }

  /** Retourne uniquement les TRES_PERTINENT qui matchent le filtre intention actif */
  getFilteredScalewayTresPertinent(): any[] {
    if (this.activeIntentFilter.length === 0) return this.scalewayResultsTresPertinent;
    return this.scalewayResultsTresPertinent.filter(r => this.matchesActiveIntentFilter(r));
  }

  /**
   * Retourne les résultats de la section 2 (Offres qui pourraient également vous intéresser) :
   * - TRES_PERTINENT non matchants (si filtre intention actif) en premier
   * - Puis tous les autres résultats (PERTINENT et en dessous), non filtrés
   */
  getScalewaySection2Results(): any[] {
    let nonMatchingTres: any[] = [];
    if (this.activeIntentFilter.length > 0) {
      nonMatchingTres = this.scalewayResultsTresPertinent.filter(r => !this.matchesActiveIntentFilter(r));
    }
    return [...nonMatchingTres, ...this.scalewayResultsOther];
  }

  private matchesActiveIntentFilter(r: any): boolean {
    const matchLocation = this.activeIntentFilter.includes('location') && this.isLocationMatched(r);
    const matchFunding = this.activeIntentFilter.includes('funding') && this.isFundingMatched(r);
    return matchLocation || matchFunding;
  }

  setActiveIntentFilter(type: string): void {
    if (type !== 'location' && type !== 'funding') return;
    const t = type as 'location' | 'funding';
    if (this.activeIntentFilter.includes(t)) {
      this.activeIntentFilter = this.activeIntentFilter.filter(v => v !== t);
    } else {
      this.activeIntentFilter = [...this.activeIntentFilter, t];
    }
  }

  isActiveIntentFilter(key: string): boolean {
    return this.activeIntentFilter.includes(key as 'location' | 'funding');
  }

  resetIntentFilter(): void {
    this.activeIntentFilter = [];
  }

  onScalewaySearch(): void {
    const q = this.scalewayQuery.trim();
    if (!q) return;

    this.startSequentialLoading();
    this.isScalewayActive = true;
    this.isAlbertSearchActive = false;
    this.sortField = 'relevance';
    this.scalewayResponseData = null;

    const params = new URLSearchParams();
    params.set('query', q);
    params.set('limit', '100');
    const filters = this.buildActiveFilters();
    const scalewayFilterKeys = ['localisation', 'discipline', 'defisSociete', 'laboratoire', 'ecole', 'annee', 'typeProposition', 'masquerSujetsAttribues', 'statutSujet'];
    for (const key of scalewayFilterKeys) {
      if (filters[key]) params.set(key, filters[key]);
    }
    const url = `${environment.apiUrl}/scaleway/propositions?${params}`;

    fetch(url)
      .then(res => {
        if (!res.ok) throw new Error('Erreur HTTP ' + res.status);
        return res.json();
      })
      .then(data => {
        this.stopSequentialLoading();
        this.scalewayResponseData = data;

        const allResults = data.results || [];
        this.totalResults = data.totalResults || allResults.length;
        this.totalPages = Math.max(1, Math.ceil(allResults.length / this.pageSize));
        this.currentPage = 0;
        this.results = allResults.slice(0, this.pageSize);

        this.scalewayVectorScores = data.vectorScores || {};
        this.scalewayScores = data.scores || {};
        this.scalewayRelevanceLevels = data.relevanceLevels || {};
        this.scalewayMatchedTypes = data.matchedTypes || {};

        const scores = data.scores || {};
        const levels = data.relevanceLevels || {};
        const sortByScore = (a: any, b: any) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0);
        const sorted = [...allResults].sort(sortByScore);
        this.scalewayResultsTresPertinent = sorted.filter((r: any) => levels[r.id] === 'TRES_PERTINENT');
        this.scalewayResultsOther = sorted.filter((r: any) => levels[r.id] !== 'TRES_PERTINENT');

        // Détection requête ambiguë
        this.showAmbigueTooMany = this.scalewayResultsTresPertinent.length > this.ambigueThreshold;
        this.showAmbigueMessage = this.scalewayResultsTresPertinent.length === 0 || this.showAmbigueTooMany;

        // Détection localisation non matchée
        this.locationNotMatched = data.locationNotMatched === true;
        this.locationMatchedMap = data.locationMatchedMap || {};
        this.fundingMatchedMap = data.fundingMatchedMap || {};
        this.intents = data.intents || {};
        // N'activer que les intentions réellement présentes dans la réponse
        const detectedIntents = Object.keys(this.intents).filter(k => k === 'location' || k === 'funding') as ('location' | 'funding')[];
        this.activeIntentFilter = detectedIntents;

        const existingState = this.searchFiltersService.load() || {};
        this.searchFiltersService.save({
          ...existingState,
          scalewayQuery: this.scalewayQuery,
          isScalewayActive: this.isScalewayActive,
          scalewayScores: this.scalewayScores,
          scalewayVectorScores: this.scalewayVectorScores,
          scalewayRelevanceLevels: this.scalewayRelevanceLevels,
          scalewayMatchedTypes: this.scalewayMatchedTypes,
          locationNotMatched: this.locationNotMatched,
          locationMatchedMap: this.locationMatchedMap,
          fundingMatchedMap: this.fundingMatchedMap,
          intents: this.intents,
        });
      })
      .catch(err => {
        console.error(err);
        this.stopSequentialLoading();
        this.isScalewayActive = false;
        this.results = [];
        this.totalResults = 0;
      });
  }

  getScalewayVectorScore(thesis: any): number {
    return thesis.id != null ? (this.scalewayVectorScores[thesis.id] ?? 0) : 0;
  }

  getScalewayScore(thesis: any): number {
    return thesis.id != null ? (this.scalewayScores[thesis.id] ?? 0) : 0;
  }

  hasScalewayRelevance(thesis: any): boolean {
    return thesis.id != null && this.scalewayRelevanceLevels[thesis.id] !== undefined;
  }

  getScalewayRelevanceLabel(thesis: any): string {
    const level: string = (thesis.id != null ? this.scalewayRelevanceLevels[thesis.id] : null) || '';
    const labels: Record<string, string> = {
      'TRES_PERTINENT': 'Très pertinent',
      'PERTINENT': 'Pertinent',
      'FAIBLEMENT_PERTINENT': 'Peu pertinent',
      'MASQUE': 'Masqué'
    };
    return labels[level] || level || '';
  }

  getScalewayRelevanceClass(thesis: any): string {
    const level = thesis.id != null ? this.scalewayRelevanceLevels[thesis.id] : null;
    return 'scaleway-' + (level || 'masque').toLowerCase();
  }

  hasScalewayMatchedType(thesis: any): boolean {
    return thesis.id != null && this.scalewayMatchedTypes[thesis.id] !== undefined;
  }

  getScalewayMatchedTypeLabel(thesis: any): string {
    const type = thesis.id != null ? this.scalewayMatchedTypes[thesis.id] : null;
    if (!type) return '';
    const labels: Record<string, string> = {
      'titre': 'Titre',
      'resume': 'Résumé',
      'mots_cles': 'Mots-clés',
      'objectif': 'Objectif',
      'contexte': 'Contexte',
      'profil': 'Profil recherché',
      'localisation': 'Localisation'
    };
    return labels[type] || type;
  }

  scrollCarousel(direction: number): void {
    this.scrollCarouselBySelector('.scaleway-carousel', direction);
  }

  scrollCarouselTo(index: number): void {
    const el = document.querySelector('.scaleway-carousel');
    if (el) {
      const items = el.querySelectorAll('.scaleway-carousel-item');
      const itemWidth = (items[0] as HTMLElement)?.offsetWidth ?? 320;
      const gap = 12;
      el.scrollTo({ left: index * (itemWidth + gap), behavior: 'smooth' });
      this.carouselDotIndex = index;
    }
  }

  private scrollCarouselBySelector(selector: string, direction: number): void {
    const el = document.querySelector(selector);
    if (el) {
      const items = el.querySelectorAll('.scaleway-carousel-item');
      const itemWidth = (items[0] as HTMLElement)?.offsetWidth ?? 320;
      const gap = 12;
      const scrollAmount = itemWidth + gap;
      el.scrollBy({ left: direction * scrollAmount, behavior: 'smooth' });
      this.updateCarouselDot(el as HTMLElement, items);
    }
  }

  onCarouselScroll(event: Event): void {
    const el = event.target as HTMLElement;
    const items = el.querySelectorAll('.scaleway-carousel-item');
    this.updateCarouselDot(el, items);
  }

  private updateCarouselDot(el: HTMLElement, items: NodeListOf<Element>): void {
    if (items.length === 0) return;
    const itemWidth = (items[0] as HTMLElement)?.offsetWidth ?? 320;
    const gap = 12;
    const scrollLeft = el.scrollLeft;
    const index = Math.round(scrollLeft / (itemWidth + gap));
    this.carouselDotIndex = Math.min(index, items.length - 1);
  }

  isLocationMatched(thesis: any): boolean {
    return thesis?.id != null && this.locationMatchedMap[String(thesis.id)] === true;
  }

  isFundingMatched(thesis: any): boolean {
    return thesis?.id != null && this.fundingMatchedMap[String(thesis.id)] === true;
  }

  getIntentIcon(type: string): string {
    const icons: Record<string, string> = {
      core: 'fr-icon-search-line',
      location: 'fr-icon-map-pin-2-line',
      funding: 'fr-icon-money-euro-circle-line'
    };
    return icons[type] || 'fr-icon-information-line';
  }

  getIntentLabel(type: string): string {
    const labels: Record<string, string> = {
      core: 'Sujet',
      location: 'Localisation',
      funding: 'Financement'
    };
    return labels[type] || type;
  }

  hasIntents(): boolean {
    return !!(this.intents && (this.intents['location'] || this.intents['funding']));
  }

  objectKeys(obj: Record<string, any>): string[] {
    return Object.keys(obj);
  }
}
