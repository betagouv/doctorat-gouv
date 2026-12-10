package fr.dinum.beta.gouv.doctorat.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.oidc.IdTokenClaimNames;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.OidcUserInfo;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

import fr.dinum.beta.gouv.doctorat.entity.ProfilDirecteurThese;
import fr.dinum.beta.gouv.doctorat.entity.Utilisateur;
import fr.dinum.beta.gouv.doctorat.enums.RoleUtilisateur;
import fr.dinum.beta.gouv.doctorat.enums.SourceAuth;
import fr.dinum.beta.gouv.doctorat.exception.PrcNotInvitedException;
import fr.dinum.beta.gouv.doctorat.repository.InvitationDirecteurTheseRepository;
import fr.dinum.beta.gouv.doctorat.repository.ProfilDirecteurTheseRepository;
import fr.dinum.beta.gouv.doctorat.repository.UtilisateurRepository;
import fr.dinum.beta.gouv.doctorat.service.PrcAccountService.ResultatConnexionPrc;
import fr.dinum.beta.gouv.doctorat.service.ProfilDtEnrichmentService.DonneesProfilDt;

@ExtendWith(MockitoExtension.class)
class PrcAccountServiceTest {

    private static final String EMAIL = "marie.curie@exemple.fr";
    private static final String SUB = "prc-sub-1";

    @Mock
    private UtilisateurRepository utilisateurRepository;
    @Mock
    private InvitationDirecteurTheseRepository invitationRepository;
    @Mock
    private ProfilDirecteurTheseRepository profilDtRepository;
    @Mock
    private ProfilDtEnrichmentService profilDtEnrichmentService;
    @Mock
    private PasswordEncoder passwordEncoder;
    @Mock
    private BrevoEmailService emailService;

    private PrcAccountService service;

    @BeforeEach
    void setUp() {
        service = new PrcAccountService(utilisateurRepository, invitationRepository,
                profilDtRepository, profilDtEnrichmentService, passwordEncoder, emailService);
        lenient().when(passwordEncoder.encode(anyString())).thenReturn("mot-de-passe-hache");
        lenient().when(utilisateurRepository.save(any(Utilisateur.class))).thenAnswer(invocation -> {
            Utilisateur u = invocation.getArgument(0);
            if (u.getId() == null) {
                u.setId("utilisateur-1");
            }
            return u;
        });
    }

    private static OidcUser oidc() {
        return oidc("0009-0008-3164-2547");
    }

    private static OidcUser oidc(String orcid) {
        Instant maintenant = Instant.now();
        Map<String, Object> claims = new HashMap<>();
        claims.put(IdTokenClaimNames.ISS, "856625");
        claims.put(IdTokenClaimNames.SUB, SUB);
        claims.put(IdTokenClaimNames.AUD, List.of("client-test"));
        claims.put(IdTokenClaimNames.IAT, maintenant);
        claims.put(IdTokenClaimNames.EXP, maintenant.plusSeconds(300));
        claims.put("state", "active");
        claims.put("type", "user-nominative");
        claims.put("principalEmail", EMAIL);
        claims.put("useFirstName", "Marie");
        claims.put("useLastName", "Curie");
        claims.put("personId", "personne-1");
        if (orcid != null) {
            claims.put("orcId", orcid);
        }
        OidcIdToken idToken = new OidcIdToken("jeton-id", maintenant,
                maintenant.plusSeconds(300), claims);
        return new DefaultOidcUser(List.of(), idToken, new OidcUserInfo(claims));
    }

    @Test
    void creationJitDirecteur_creeEtCompleteLeProfilDepuisLesSujets() {
        when(utilisateurRepository.findByPrcSub(SUB)).thenReturn(Optional.empty());
        when(utilisateurRepository.findByEmailIgnoreCaseAndTrim(EMAIL)).thenReturn(Optional.empty());
        when(invitationRepository.existsByEmail(EMAIL)).thenReturn(true);
        when(profilDtEnrichmentService.enrichirDepuisInvitation(EMAIL)).thenReturn(
                new DonneesProfilDt("Univ Invitante", "ED Invitante", "Labo Invitant",
                        List.of("Sciences et technologies de l'information et de la communication"),
                        "0000-0002-1825-0097"));

        ResultatConnexionPrc resultat = service.trouverOuCreer(oidc(), RoleUtilisateur.DIRECTEUR_THESE);

        assertTrue(resultat.compteCree());
        assertEquals(SourceAuth.PROJETS_RECHERCHE_CONNECT, resultat.utilisateur().getSourceAuth());
        assertEquals("Marie", resultat.utilisateur().getPrenom());

        ArgumentCaptor<ProfilDirecteurThese> captor = ArgumentCaptor.forClass(ProfilDirecteurThese.class);
        verify(profilDtRepository).save(captor.capture());
        ProfilDirecteurThese profil = captor.getValue();
        assertEquals("utilisateur-1", profil.getUtilisateur().getId());
        assertEquals("Univ Invitante", profil.getEtablissement());
        assertEquals("ED Invitante", profil.getEcoleDoctorale());
        assertEquals("Labo Invitant", profil.getLaboratoire());
        assertEquals(List.of("Sciences et technologies de l'information et de la communication"),
                profil.getDomaineScientifique());
        // PRC est prioritaire sur l'ORCID issu du sujet ADUM/Amethis.
        assertEquals("0009-0008-3164-2547", profil.getOrcid());
    }

    @Test
    void creationJitDirecteur_orcidPrcAbsent_repliSurLeSujetAdum() {
        when(utilisateurRepository.findByPrcSub(SUB)).thenReturn(Optional.empty());
        when(utilisateurRepository.findByEmailIgnoreCaseAndTrim(EMAIL)).thenReturn(Optional.empty());
        when(invitationRepository.existsByEmail(EMAIL)).thenReturn(true);
        when(profilDtEnrichmentService.enrichirDepuisInvitation(EMAIL)).thenReturn(
                new DonneesProfilDt(null, null, null, List.of(), "0000-0002-1825-0097"));

        service.trouverOuCreer(oidc(null), RoleUtilisateur.DIRECTEUR_THESE);

        ArgumentCaptor<ProfilDirecteurThese> captor = ArgumentCaptor.forClass(ProfilDirecteurThese.class);
        verify(profilDtRepository).save(captor.capture());
        assertEquals("0000-0002-1825-0097", captor.getValue().getOrcid());
    }

    @Test
    void creationJitCandidat_neCreePasDeProfilDirecteur() {
        when(utilisateurRepository.findByPrcSub(SUB)).thenReturn(Optional.empty());
        when(utilisateurRepository.findByEmailIgnoreCaseAndTrim(EMAIL)).thenReturn(Optional.empty());

        ResultatConnexionPrc resultat = service.trouverOuCreer(oidc(), RoleUtilisateur.CANDIDAT);

        assertTrue(resultat.compteCree());
        verify(profilDtRepository, never()).save(any(ProfilDirecteurThese.class));
        verify(profilDtEnrichmentService, never()).enrichirDepuisInvitation(anyString());
    }

    @Test
    void creationJitDirecteurNonInvite_refuseSansCreerDeProfil() {
        when(utilisateurRepository.findByPrcSub(SUB)).thenReturn(Optional.empty());
        when(utilisateurRepository.findByEmailIgnoreCaseAndTrim(EMAIL)).thenReturn(Optional.empty());
        when(invitationRepository.existsByEmail(EMAIL)).thenReturn(false);

        assertThrows(PrcNotInvitedException.class,
                () -> service.trouverOuCreer(oidc(), RoleUtilisateur.DIRECTEUR_THESE));
        verify(profilDtRepository, never()).save(any(ProfilDirecteurThese.class));
    }
}
