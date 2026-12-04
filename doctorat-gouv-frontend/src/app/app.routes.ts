import { Routes } from '@angular/router';
import { Search } from './search/search';
import { PropositionDetail } from './proposition-detail/proposition-detail';
import { Contact } from './contact/contact';
import { Connexion } from './connexion/connexion';
import { Activation } from './activation/activation';
import { Logout } from './logout/logout';
import { InscriptionCoordonnees } from './inscription/inscription-coordonnees/inscription-coordonnees';
import { InscriptionDocuments } from './inscription/inscription-documents/inscription-documents';
import { InscriptionTerminee } from './inscription/inscription-terminee/inscription-terminee';
import { EspaceCandidat } from './espace-candidat/espace-candidat';
import { TableauDeBordCandidat } from './espace-candidat/tableau-de-bord-candidat/tableau-de-bord-candidat';
import { DemandeCandidatComponent } from './espace-candidat/demande-candidat/demande-candidat';
import { DemandeMiseEnRelation } from './demande-mise-en-relation/demande-mise-en-relation';
import { EspaceDirecteurThese } from './espace-directeur-these/espace-directeur-these';
import { TableauDeBordDirecteurThese } from './espace-directeur-these/tableau-de-bord-directeur-these/tableau-de-bord-directeur-these';
import { MesSujetsDirecteurThese } from './espace-directeur-these/mes-sujets-directeur-these/mes-sujets-directeur-these';
import { MesOffresDirecteurThese } from './espace-directeur-these/mes-offres-directeur-these/mes-offres-directeur-these';
import { DemandeDirecteurThese } from './espace-directeur-these/demande-directeur-these/demande-directeur-these';
import { OffreEncadrement } from './offre-encadrement/offre-encadrement';
import { inscriptionGuard } from './inscription/inscription.guard';
import { authGuard } from './guards/auth.guard';
import { profilCompletGuard } from './guards/profil-complet.guard';

export const routes: Routes = [
  { path: '', component: Search },
  { path: 'search', component: Search },
  { path: 'proposition', component: PropositionDetail },
  { path: 'contact', component: Contact },
  { path: 'connexion', component: Connexion },
  { path: 'activation', component: Activation },
  { path: 'logout', component: Logout },
  { path: 'inscription', redirectTo: 'inscription/coordonnees', pathMatch: 'full' },
  { path: 'inscription/coordonnees', component: InscriptionCoordonnees },
  { path: 'inscription/documents', component: InscriptionDocuments, canActivate: [inscriptionGuard] },
  { path: 'inscription/terminee', component: InscriptionTerminee },
  { path: 'espace-demandeur', component: EspaceCandidat, canActivate: [authGuard] },
  // Redirection legacy (ticket 185) : ancienne URL conservée pour les signets et les mails déjà envoyés
  { path: 'espace-candidat', redirectTo: 'espace-demandeur', pathMatch: 'full' },
  { path: 'tableau-de-bord-demandeur', component: TableauDeBordCandidat, canActivate: [authGuard, profilCompletGuard] },
  // Redirection legacy (ticket 185) : ancienne URL conservée pour les signets et les mails déjà envoyés
  { path: 'tableau-de-bord-candidat', redirectTo: 'tableau-de-bord-demandeur', pathMatch: 'full' },
  { path: 'demande-candidat', component: DemandeCandidatComponent, canActivate: [authGuard, profilCompletGuard] },
  { path: 'demande-mise-en-relation', component: DemandeMiseEnRelation, canActivate: [authGuard, profilCompletGuard] },
  { path: 'espace-directeur-these', component: EspaceDirecteurThese, canActivate: [authGuard] },
  { path: 'tableau-de-bord-directeur-these', component: TableauDeBordDirecteurThese, canActivate: [authGuard] },
  { path: 'mes-sujets-directeur-these', component: MesSujetsDirecteurThese, canActivate: [authGuard] },
  { path: 'mes-offres-directeur-these', component: MesOffresDirecteurThese, canActivate: [authGuard] },
  { path: 'demande-directeur-these', component: DemandeDirecteurThese, canActivate: [authGuard] },
  { path: 'offre-encadrement', component: OffreEncadrement },
];
