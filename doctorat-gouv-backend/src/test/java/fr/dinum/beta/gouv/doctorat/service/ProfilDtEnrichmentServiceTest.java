package fr.dinum.beta.gouv.doctorat.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import fr.dinum.beta.gouv.doctorat.entity.InvitationDirecteurThese;
import fr.dinum.beta.gouv.doctorat.entity.PropositionThese;
import fr.dinum.beta.gouv.doctorat.enums.SourceThese;
import fr.dinum.beta.gouv.doctorat.repository.InvitationDirecteurTheseRepository;
import fr.dinum.beta.gouv.doctorat.repository.PropositionTheseRepository;
import fr.dinum.beta.gouv.doctorat.service.ProfilDtEnrichmentService.DonneesProfilDt;

@ExtendWith(MockitoExtension.class)
class ProfilDtEnrichmentServiceTest {

    private static final String EMAIL = "marie.curie@exemple.fr";
    private static final String DOMAINE_STIC =
            "Sciences et technologies de l'information et de la communication";

    @Mock
    private PropositionTheseRepository propositionTheseRepository;
    @Mock
    private InvitationDirecteurTheseRepository invitationRepository;

    @InjectMocks
    private ProfilDtEnrichmentService service;

    private static PropositionThese sujet(long id, SourceThese source, boolean active,
                                         String directionEmail, String codirectionEmail,
                                         LocalDateTime dateMaj, int annee,
                                         String etablissement, String ecoleDoctorale,
                                         String laboratoire, String domaine) {
        PropositionThese p = new PropositionThese();
        p.setId(id);
        p.setSource(source);
        p.setActive(active);
        p.setDirectionTheseEmail(directionEmail);
        p.setCodirectionTheseEmail(codirectionEmail);
        p.setDateMaj(dateMaj);
        p.setAnnee(annee);
        p.setEtablissementLibelle(etablissement);
        p.setEcoleDoctoraleLibelle(ecoleDoctorale);
        p.setUniteRechercheLibelle(laboratoire);
        p.setDomaineScientifique(domaine);
        return p;
    }

    @Test
    void enrichir_sujetInvitationPrioritaireMemeSiEmailChangeEtInactif() {
        PropositionThese invitation = sujet(1L, SourceThese.ADUM, false, EMAIL, null,
                LocalDateTime.of(2024, 1, 1, 0, 0), 2024,
                "Univ Invitante", "ED Invitante", "Labo Invitant", "9");
        invitation.setDirectionTheseOrcid("0000-0002-1825-0097");
        PropositionThese autre = sujet(2L, SourceThese.AMETHIS, true, EMAIL, null,
                LocalDateTime.of(2026, 1, 1, 0, 0), 2026,
                "Univ Autre", "ED Autre", "Labo Autre", "1");

        when(propositionTheseRepository.findById(1L)).thenReturn(Optional.of(invitation));
        when(propositionTheseRepository.findByDirectionTheseEmail(EMAIL)).thenReturn(List.of(autre));

        DonneesProfilDt donnees = service.enrichir(EMAIL, 1L);

        assertEquals("Univ Invitante", donnees.etablissement());
        assertEquals("ED Invitante", donnees.ecoleDoctorale());
        assertEquals("Labo Invitant", donnees.laboratoire());
        assertEquals(List.of(DOMAINE_STIC), donnees.domainesScientifiques());
        assertEquals("0000-0002-1825-0097", donnees.orcid());
    }

    @Test
    void enrichir_codirecteurNeDonneAucuneMetadonnee() {
        // Le sujet appartient à un autre directeur : notre e-mail n'est qu'en codirection.
        PropositionThese sujetDuAutre = sujet(5L, SourceThese.ADUM, true,
                "principal@exemple.fr", EMAIL,
                LocalDateTime.of(2026, 1, 1, 0, 0), 2026,
                "Univ Du Directeur", "ED Du Directeur", "Labo Du Directeur", "9");

        // Même si l'invitation est mal reliée et que la requête renvoie le sujet,
        // le service doit le rejeter : aucun champ ne doit être copié.
        when(propositionTheseRepository.findById(5L)).thenReturn(Optional.of(sujetDuAutre));
        when(propositionTheseRepository.findByDirectionTheseEmail(EMAIL)).thenReturn(List.of(sujetDuAutre));

        DonneesProfilDt donnees = service.enrichir(EMAIL, 5L);

        assertNull(donnees.etablissement());
        assertNull(donnees.ecoleDoctorale());
        assertNull(donnees.laboratoire());
        assertTrue(donnees.domainesScientifiques().isEmpty());
        assertNull(donnees.orcid());
        // La requête Autorisation (direction OU codirection) ne doit jamais être utilisée ici.
        verify(propositionTheseRepository, never()).findByDirectionOuCodirectionEmail(anyString());
    }

    @Test
    void enrichir_sansInvitation_prendLeSujetActifLePlusRecentEtCombleUnChampVide() {
        PropositionThese ancien = sujet(3L, SourceThese.ADUM, true, EMAIL, null,
                LocalDateTime.of(2025, 1, 1, 0, 0), 2025,
                "Univ Ancienne", "ED Ancienne", "Labo Ancien", "1");
        PropositionThese recent = sujet(2L, SourceThese.AMETHIS, true, EMAIL, null,
                LocalDateTime.of(2026, 1, 1, 0, 0), 2026,
                "Univ Recente", "  ", "Labo Recent", "9");
        PropositionThese desactive = sujet(4L, SourceThese.ADUM, false, EMAIL, null,
                LocalDateTime.of(2027, 1, 1, 0, 0), 2027,
                "Univ Desactivee", "ED Desactivee", "Labo Desactive", null);
        PropositionThese interne = sujet(6L, SourceThese.DOCTORAT_GOUV, true, EMAIL, null,
                LocalDateTime.of(2027, 1, 1, 0, 0), 2027,
                "Univ Interne", "ED Interne", "Labo Interne", null);

        when(propositionTheseRepository.findByDirectionTheseEmail(EMAIL))
                .thenReturn(List.of(ancien, desactive, interne, recent));

        DonneesProfilDt donnees = service.enrichir(EMAIL, null);

        assertEquals("Univ Recente", donnees.etablissement());
        assertEquals("ED Ancienne", donnees.ecoleDoctorale());
        assertEquals("Labo Recent", donnees.laboratoire());
        assertEquals(List.of(DOMAINE_STIC), donnees.domainesScientifiques());
    }

    @Test
    void enrichirDepuisInvitation_chargeLeSujetEnregistreSurLInvitation() {
        InvitationDirecteurThese invitation = InvitationDirecteurThese.builder()
                .email(EMAIL)
                .propositionTheseId(7L)
                .build();
        PropositionThese sujet = sujet(7L, SourceThese.ADUM, false, EMAIL, null,
                LocalDateTime.of(2024, 6, 1, 0, 0), 2024,
                "Univ Invitante", "ED Invitante", "Labo Invitant", null);

        when(invitationRepository.findByEmail(EMAIL)).thenReturn(Optional.of(invitation));
        when(propositionTheseRepository.findById(7L)).thenReturn(Optional.of(sujet));
        when(propositionTheseRepository.findByDirectionTheseEmail(EMAIL)).thenReturn(List.of());

        DonneesProfilDt donnees = service.enrichirDepuisInvitation(EMAIL);

        assertEquals("Univ Invitante", donnees.etablissement());
        verify(propositionTheseRepository).findById(7L);
    }

    @Test
    void enrichir_sansEmail_neInterrogeAucunDepot() {
        DonneesProfilDt donnees = service.enrichir(null, 1L);

        assertTrue(donnees.domainesScientifiques().isEmpty());
        assertNull(donnees.etablissement());
        verifyNoInteractions(propositionTheseRepository, invitationRepository);
    }
}
