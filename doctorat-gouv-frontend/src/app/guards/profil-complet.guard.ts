import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { CandidatService } from '../services/candidat.service';
import { map, catchError, of } from 'rxjs';

/**
 * Garde pour les routes candidat : redirige vers le wizard de complétion
 * de profil si le candidat n'a pas encore renseigné son profil complet
 * (situation + CV + au moins une pièce jointe).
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
      const complet = !!profil && !!profil.situation && !!profil.cv && Array.isArray(profil.pieces) && profil.pieces.length > 0;
      if (complet) {
        return true;
      }
      return router.createUrlTree(['/inscription/coordonnees']);
    }),
    catchError(() => of(router.createUrlTree(['/inscription/coordonnees'])))
  );
};