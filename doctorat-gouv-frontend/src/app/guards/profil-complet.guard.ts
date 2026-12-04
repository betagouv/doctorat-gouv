import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { CandidatService } from '../services/candidat.service';
import { estSituationPartenaire, ProfilResponse } from '../models/profil.model';
import { map, catchError, of } from 'rxjs';

/**
 * Un profil est complet s'il a une situation et au moins une pièce jointe,
 * plus un CV **sauf pour le parcours partenariat** (2 documents dédiés, aucun CV).
 *
 * La condition reprend la logique de l'étape 2 de l'inscription
 * (`estSituationPartenaire`) : sans elle, un candidat partenaire qui vient de
 * terminer la complétion de profil était renvoyé à l'étape 1 alors que sa
 * soumission avait réussi (`profil.cv` restant null).
 */
export function profilEstComplet(profil: ProfilResponse | null | undefined): boolean {
  if (!profil || !profil.situation) {
    return false;
  }
  if (!Array.isArray(profil.pieces) || profil.pieces.length === 0) {
    return false;
  }
  return estSituationPartenaire(profil.situation) || !!profil.cv;
}

/**
 * Garde pour les routes candidat : redirige vers le wizard de complétion
 * de profil si le candidat n'a pas encore renseigné son profil complet.
 */
export const profilCompletGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const candidatService = inject(CandidatService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/connexion']);
  }

  const user = auth.currentUser();
  if (!user || user.role !== 'CANDIDAT') {
    return true;
  }

  return candidatService.getProfil().pipe(
    map(profil => {
      if (profilEstComplet(profil)) {
        return true;
      }
      return router.createUrlTree(['/inscription/coordonnees']);
    }),
    catchError(() => of(router.createUrlTree(['/inscription/coordonnees'])))
  );
};