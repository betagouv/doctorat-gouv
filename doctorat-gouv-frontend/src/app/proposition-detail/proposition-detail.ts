import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, ActivatedRoute} from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PropositionTheseService } from '../services/proposition-these-service';
import { ContactContextService } from '../services/contact-context-service';
import { DemandeMiseEnRelationContextService } from '../services/demande-mise-en-relation-context.service';
import { AuthService } from '../services/auth.service';
import { DirecteurTheseService } from '../services/directeur-these.service';
import { PropositionTheseDto } from '../models/proposition-these-dto.model';
import { DynamicDatePipe } from '../pipes/dynamic-date-pipe';
import { DefaultValuePipe } from '../pipes/default-value-pipe';
import { Nl2brPipe } from '../pipes/nl2br-pipe';
import { TranslateService } from '@ngx-translate/core';
import { HostListener } from '@angular/core';
import { Title, Meta } from '@angular/platform-browser';

@Component({
	selector: 'app-proposition-detail',
	standalone: true,
	imports: [
		CommonModule,
		RouterModule,
		DefaultValuePipe,
		Nl2brPipe,
		TranslateModule,
		DynamicDatePipe
	],
	templateUrl: './proposition-detail.html',
	styleUrl: './proposition-detail.scss',
})
export class PropositionDetail {

	thesisId!: number;
	thesis: PropositionTheseDto | null = null;
	
	openTooltip: string | null = null;
	
	errorMessage: string | null = null;

	/** Bascule « demandes de mise en relation » : visible seulement si le DT connecté est propriétaire (ticket 235). */
	peutGererDemandes = false;
	demandesEnCours = false;
	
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
		private propositionTheseService: PropositionTheseService,
		private contactContextService: ContactContextService,
		private demandeContextService: DemandeMiseEnRelationContextService,
		private directeurTheseService: DirecteurTheseService,
		public authService: AuthService,
		public translate: TranslateService,
		private titleService: Title,
		private metaService: Meta
	) { }


	ngOnInit(): void {
		 // 1️ - Lecture du paramètre d'URL (toujours une chaîne)
		 const idParam = this.route.snapshot.queryParamMap.get('id');
		 // 2️ - Conversion en nombre – si la conversion échoue, on obtient NaN
		 this.thesisId = idParam ? Number(idParam) : NaN;

		 // 3️ - Appel du service
		 this.propositionTheseService
		   .getThesisById(this.thesisId)               // le service attend un number
		   .subscribe((data: PropositionTheseDto) => {
		     this.thesis = data;
			 const titre = this.thesis.theseTitre || this.thesis.theseTitreAnglais || 'Sans titre';
			 const shortTitre = titre.length > 80 ? titre.substring(0, 77) + '…' : titre;
			 this.titleService.setTitle(`${shortTitre} — Doctorat.gouv.fr`);

			 const resume = this.translate.currentLang === 'en'
			   ? (this.thesis.resumeAnglais || this.thesis.resume)
			   : (this.thesis.resume || this.thesis.resumeAnglais);
			 const shortDesc = resume
			   ? (resume.length > 157 ? resume.substring(0, 154) + '…' : resume)
			   : (this.translate.currentLang === 'en'
			       ? 'PhD thesis topic on ' + (this.thesis.theseTitreAnglais || this.thesis.theseTitre)
			       : 'Sujet de thèse : ' + (this.thesis.theseTitre || this.thesis.theseTitreAnglais));
			 this.metaService.updateTag({ name: 'description', content: shortDesc });
			 this.chargerDroitsDemandes();
		   });
	}

	/**
	 * Affiche la bascule demandes uniquement pour le DT connecté et propriétaire
	 * du sujet (le backend répond 404 pour tout autre cas, y compris la codirection).
	 */
	private chargerDroitsDemandes(): void {
		const user = this.authService.currentUser();
		if (user?.role !== 'DIRECTEUR_THESE' || !this.thesisId || isNaN(this.thesisId)) {
			this.peutGererDemandes = false;
			return;
		}
		this.directeurTheseService.getDroitsDemandes(this.thesisId).pipe(
			catchError(() => of(null))
		).subscribe(droits => {
			this.peutGererDemandes = !!droits?.peutGerer;
			if (droits && this.thesis) {
				this.thesis.accepteDemandesMiseEnRelation = droits.accepteDemandes;
			}
		});
	}

	/** Ferme/rouvre les demandes de mise en relation sur ce sujet (ticket 235). */
	basculerDemandes(): void {
		if (!this.thesis || this.demandesEnCours) {
			return;
		}
		const cible = this.thesis.accepteDemandesMiseEnRelation === false;
		this.demandesEnCours = true;
		this.directeurTheseService.setAccepteDemandes(this.thesisId, cible).subscribe({
			next: (maj) => {
				this.thesis!.accepteDemandesMiseEnRelation = maj?.accepteDemandesMiseEnRelation ?? cible;
				this.demandesEnCours = false;
			},
			error: () => {
				this.demandesEnCours = false;
			}
		});
	}

	/**
	 * Sujet actif (ticket 235, bloc 4) : date limite absente ou non dépassée
	 * (à la journée près) et demandes non fermées par la direction de thèse.
	 * Sert à masquer le bouton de demande sur la fiche.
	 */
	estActif(thesis: PropositionTheseDto | null): boolean {
		if (!thesis || thesis.accepteDemandesMiseEnRelation === false) {
			return false;
		}
		if (!thesis.dateLimiteCandidature) {
			return true;
		}
		const limite = new Date(thesis.dateLimiteCandidature.replace(' ', 'T'));
		if (isNaN(limite.getTime())) {
			return true;
		}
		const debutJour = new Date();
		debutJour.setHours(0, 0, 0, 0);
		return limite.getTime() >= debutJour.getTime();
	}
	
	getFirstDomaine(thesis: { domainesImpactListe: string[] | null }): string | null {
	  return thesis.domainesImpactListe?.[0] ?? null;
	}
	
	getFirstDomaineWithMaxLength(thesis: { domainesImpactListe: string[] | null }, maxLength = 10): string | null {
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
	
	goToContact() {
	  // 1 - Vérification stricte du sujet
	  if (!this.thesis || !this.thesisId || this.thesisId === 0) {
	    console.warn("Sujet invalide : impossible d’ouvrir le formulaire de contact.");
	    this.errorMessage = "Ce sujet n’est pas disponible pour une prise de contact.";
	    return;
	  }

	  // 2 - Mise à jour du contexte (sessionStorage + mémoire)
	  this.contactContextService.setContext(
	    this.thesisId,
	    this.thesis.theseTitre ?? null,
	    this.thesis.deposantEmail ?? null,
	    this.thesis.typeProposition ?? null,
		this.thesis.sujetAttribue ?? null
	  );

	  // 3 - Navigation vers la page contact
	  this.router.navigate(['/contact']);
	}

	goToDemandeMiseEnRelation() {
		if (!this.thesis || !this.thesisId || this.thesisId === 0) {
			return;
		}

		const estConnecte = this.authService.isLoggedIn();

		this.demandeContextService.setContext(
			this.thesisId,
			this.thesis.theseTitre ?? null,
			this.thesis.typeProposition ?? null,
			!estConnecte
		);

		if (estConnecte) {
			this.router.navigate(['/demande-mise-en-relation']);
		} else {
			this.router.navigate(['/connexion'], { queryParams: { returnUrl: '/demande-mise-en-relation' } });
		}
	}

	getThesisTitle(thesis: any): string {
	  const lang = this.translate.currentLang;

	  if (lang === 'en') {
	    if (thesis.theseTitreAnglais && thesis.theseTitreAnglais.trim() !== '') {
	      return thesis.theseTitreAnglais;
	    }
	  }

	  return thesis.theseTitre;
	}
	
	getThesisResume(thesis: any): string {
	  const lang = this.translate.currentLang;

	  if (lang === 'en') {
	    if (thesis.resumeAnglais && thesis.resumeAnglais.trim() !== '') {
	      return thesis.resumeAnglais;
	    }
	  }

	  return thesis.resume;
	}
	
	getProfilRecherche(thesis: any): string {
	  const lang = this.translate.currentLang;

	  if (lang === 'en') {
	    if (thesis.profilRechercheAnglais && thesis.profilRechercheAnglais.trim() !== '') {
	      return thesis.profilRechercheAnglais;
	    }
	  }

	  return thesis.profilRecherche;
	}
	
	getMotsCles(thesis: any): Record<string, string> {
	  const lang = this.translate.currentLang;

	  const fr = thesis?.motsCles || {};
	  const en = thesis?.motsClesAnglais || {};

	  const result: Record<string, string> = {};

	  // On part des clés FR (référence)
	  Object.keys(fr).forEach(key => {
	    const frValue = fr[key];
	    const enValue = en[key];

	    if (lang === 'en') {
	      if (enValue && enValue.trim() !== '') {
	        result[key] = enValue;
	        return;
	      }
	    }

	    // Fallback sur FR
	    result[key] = frValue;
	  });

	  return result;
	}


	get currentLang(): string {
	  return this.translate.currentLang;
	}
	
	openUrl(url: string) {
	  window.open(url, '_blank');
	}
	
	@HostListener('document:keydown.escape')
	onEscapePress(): void {
	  this.closeTooltip();
	}

	toggleTooltip(id: string) {
	  this.openTooltip = this.openTooltip === id ? null : id;
	}
	
	closeTooltip() {
	  this.openTooltip = null;
	}
	
	@HostListener('document:click', ['$event'])
	onDocumentClick(event: Event) {
	  const target = event.target as HTMLElement;

	  // Si on clique sur un bouton tooltip → ne pas fermer
	  if (target.closest('.tooltip-btn')) {
	    return;
	  }

	  // Si on clique dans un tooltip → ne pas fermer
	  if (target.closest('.fr-tooltip')) {
	    return;
	  }

	  // Sinon → fermer
	  this.closeTooltip();
	}


}
