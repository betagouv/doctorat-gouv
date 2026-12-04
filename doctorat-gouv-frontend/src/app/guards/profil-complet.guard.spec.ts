import { ProfilResponse } from '../models/profil.model';
import { profilEstComplet } from './profil-complet.guard';

describe('profilEstComplet', () => {

  const fichier = (nom: string) => ({ filename: nom, size: 10 });

  function profil(overrides: Partial<ProfilResponse> = {}): ProfilResponse {
    return {
      civilite: null,
      nom: 'DUPONT',
      prenom: 'Jean',
      situation: 'ETUDIANT_MASTER',
      email: 'jean.dupont@example.fr',
      pendingEmail: null,
      telephone: null,
      photoUrl: null,
      competences: [],
      nbCandidatures: 0,
      orcid: null,
      etablissement: null,
      laboratoire: null,
      cv: fichier('cv.pdf'),
      pieces: [fichier('piece.pdf')],
      ...overrides,
    } as ProfilResponse;
  }

  it('refuse un profil absent', () => {
    expect(profilEstComplet(null)).toBeFalse();
    expect(profilEstComplet(undefined)).toBeFalse();
  });

  it('refuse un profil sans situation', () => {
    expect(profilEstComplet(profil({ situation: '' }))).toBeFalse();
  });

  it('refuse un profil sans piece jointe', () => {
    expect(profilEstComplet(profil({ pieces: [] }))).toBeFalse();
  });

  it('accepte un profil candidat complet (situation + CV + piece)', () => {
    expect(profilEstComplet(profil())).toBeTrue();
  });

  it('refuse un profil candidat sans CV', () => {
    expect(profilEstComplet(profil({ cv: null }))).toBeFalse();
  });

  // Regression : le parcours partenariat (2 documents dedies) n'envoie aucun CV.
  // Le guard exigeait un CV et renvoyait l'utilisateur a l'etape 1 apres une
  // complétion pourtant réussie.
  it('accepte un profil partenariat sans CV des lors qu il a des pieces', () => {
    expect(profilEstComplet(profil({
      situation: 'PARTENARIAT_ENTREPRISE',
      cv: null,
      pieces: [fichier('organisation.pdf'), fichier('partenariat.pdf')],
    }))).toBeTrue();
  });

  it('refuse un profil partenariat sans piece', () => {
    expect(profilEstComplet(profil({
      situation: 'PARTENARIAT_ORGANISATION',
      cv: null,
      pieces: [],
    }))).toBeFalse();
  });
});
