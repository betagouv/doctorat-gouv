package fr.dinum.beta.gouv.doctorat.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import fr.dinum.beta.gouv.doctorat.config.JwtConfig;
import fr.dinum.beta.gouv.doctorat.dto.ConnexionRequest;
import fr.dinum.beta.gouv.doctorat.dto.InscriptionCompletRequest;
import fr.dinum.beta.gouv.doctorat.service.InscriptionFileService;
import fr.dinum.beta.gouv.doctorat.dto.ConnexionResponse;
import fr.dinum.beta.gouv.doctorat.dto.InscriptionRequest;
import fr.dinum.beta.gouv.doctorat.dto.UtilisateurDto;
import fr.dinum.beta.gouv.doctorat.entity.ProfilCandidat;
import fr.dinum.beta.gouv.doctorat.entity.Utilisateur;
import fr.dinum.beta.gouv.doctorat.enums.DemarcheType;
import fr.dinum.beta.gouv.doctorat.enums.RoleUtilisateur;
import fr.dinum.beta.gouv.doctorat.enums.SourceAuth;
import fr.dinum.beta.gouv.doctorat.repository.InvitationDirecteurTheseRepository;
import fr.dinum.beta.gouv.doctorat.repository.ProfilCandidatRepository;
import fr.dinum.beta.gouv.doctorat.repository.UtilisateurRepository;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UtilisateurRepository utilisateurRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtConfig jwtConfig;

    @Mock
    private InscriptionFileService inscriptionFileService;

    @Mock
    private InvitationDirecteurTheseRepository invitationRepository;

    @Mock
    private ProfilCandidatRepository profilCandidatRepository;

    @Mock
    private BrevoEmailService emailService;

    @InjectMocks
    private AuthService authService;

    private Utilisateur utilisateur;

    @BeforeEach
    void setUp() {
        utilisateur = new Utilisateur();
        utilisateur.setId("uuid-test");
        utilisateur.setEmail("test@exemple.fr");
        utilisateur.setMotDePasse("$2a$10$hashedPassword");
        utilisateur.setPrenom("Jean");
        utilisateur.setNom("Dupont");
        utilisateur.setRole(RoleUtilisateur.CANDIDAT);
        utilisateur.setSourceAuth(SourceAuth.MANUEL);
        utilisateur.setActif(true);
        utilisateur.setEmailVerified(true);
        utilisateur.setDateCreation(LocalDateTime.now());

        ReflectionTestUtils.setField(authService, "frontendBaseUrl", "https://app.doctorat.gouv.fr");
    }

    // ==================== INSCRIPTION ====================

    @Test
    void inscrire_avecDonneesValides_retourneUtilisateurDto() {
        InscriptionRequest request = new InscriptionRequest();
        request.setEmail("nouveau@exemple.fr");
        request.setMotDePasse("MotDePasse1234!");
        request.setPrenom("Marie");
        request.setNom("Curie");
        request.setRole(RoleUtilisateur.CANDIDAT);

        when(utilisateurRepository.existsByEmailIgnoreCaseAndTrim("nouveau@exemple.fr")).thenReturn(false);
        when(passwordEncoder.encode("MotDePasse1234!")).thenReturn("$2a$10$encoded");
        when(utilisateurRepository.save(any(Utilisateur.class))).thenAnswer(invocation -> {
            Utilisateur u = invocation.getArgument(0);
            u.setId("uuid-genere");
            return u;
        });

        ConnexionResponse result = authService.inscrire(request);

        assertNotNull(result);
        assertNull(result.getToken());
        assertNotNull(result.getUtilisateur());
        assertEquals("nouveau@exemple.fr", result.getUtilisateur().getEmail());
        assertEquals("Marie", result.getUtilisateur().getPrenom());
        assertEquals("Curie", result.getUtilisateur().getNom());
        assertEquals(RoleUtilisateur.CANDIDAT, result.getUtilisateur().getRole());
        assertEquals(SourceAuth.MANUEL, result.getUtilisateur().getSourceAuth());
        assertEquals(false, result.getUtilisateur().getActif());
        assertNotNull(result.getUtilisateur().getDateCreation());
        assertEquals(0L, result.getExpiresIn());

        verify(utilisateurRepository).existsByEmailIgnoreCaseAndTrim("nouveau@exemple.fr");
        verify(passwordEncoder).encode("MotDePasse1234!");
        verify(utilisateurRepository).save(any(Utilisateur.class));
    }

    @Test
    void inscrire_emailDejaExistant_reponseNeutreSansMail() throws Exception {
        InscriptionRequest request = new InscriptionRequest();
        request.setEmail("existant@exemple.fr");
        request.setMotDePasse("MotDePasse1234!");
        request.setPrenom("Test");
        request.setNom("User");
        request.setRole(RoleUtilisateur.CANDIDAT);

        when(utilisateurRepository.existsByEmailIgnoreCaseAndTrim("existant@exemple.fr")).thenReturn(true);

        ConnexionResponse result = authService.inscrire(request);

        assertNotNull(result);
        assertNull(result.getToken());
        assertEquals("existant@exemple.fr", result.getUtilisateur().getEmail());
        verify(utilisateurRepository, never()).save(any());
        verify(emailService, never()).sendTemplateEmail(anyString(), anyInt(), anyMap());
    }

    // ==================== CONNEXION ====================

    @Test
    void connecter_avecBonnesIdentifiants_retourneConnexionResponse() {
        ConnexionRequest request = new ConnexionRequest();
        request.setEmail("test@exemple.fr");
        request.setMotDePasse("MotDePasse1234!");

        when(utilisateurRepository.findByEmailIgnoreCaseAndTrim("test@exemple.fr")).thenReturn(Optional.of(utilisateur));
        when(passwordEncoder.matches("MotDePasse1234!", "$2a$10$hashedPassword")).thenReturn(true);
        when(jwtConfig.getExpirationMs()).thenReturn(86400000L);
        when(jwtConfig.getSecret()).thenReturn("VGhpc0lzQVZlcnlMb25nU2VjcmV0S2V5Rm9ySlRXVGVzdGluZ1B1cnBvc2Vz");

        ConnexionResponse response = authService.connecter(request);

        assertNotNull(response);
        assertNotNull(response.getToken());
        assertNotNull(response.getUtilisateur());
        assertEquals("test@exemple.fr", response.getUtilisateur().getEmail());
        assertEquals(86400000L, response.getExpiresIn());

        verify(utilisateurRepository).findByEmailIgnoreCaseAndTrim("test@exemple.fr");
        verify(passwordEncoder).matches("MotDePasse1234!", "$2a$10$hashedPassword");
    }

    @Test
    void connecter_emailInconnu_lanceException() {
        ConnexionRequest request = new ConnexionRequest();
        request.setEmail("inconnu@exemple.fr");
        request.setMotDePasse("MotDePasse1234!");

        when(utilisateurRepository.findByEmailIgnoreCaseAndTrim("inconnu@exemple.fr")).thenReturn(Optional.empty());

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> authService.connecter(request)
        );

        assertEquals("Email ou mot de passe incorrect", exception.getMessage());
    }

    @Test
    void connecter_motDePasseIncorrect_lanceException() {
        ConnexionRequest request = new ConnexionRequest();
        request.setEmail("test@exemple.fr");
        request.setMotDePasse("MauvaisMotDePasse!");

        when(utilisateurRepository.findByEmailIgnoreCaseAndTrim("test@exemple.fr")).thenReturn(Optional.of(utilisateur));
        when(passwordEncoder.matches("MauvaisMotDePasse!", "$2a$10$hashedPassword")).thenReturn(false);

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> authService.connecter(request)
        );

        assertEquals("Email ou mot de passe incorrect", exception.getMessage());
    }

    // ==================== GET UTILISATEUR ====================

    @Test
    void getUtilisateur_idExistant_retourneUtilisateurDto() {
        when(utilisateurRepository.findById("uuid-test")).thenReturn(Optional.of(utilisateur));

        UtilisateurDto result = authService.getUtilisateur("uuid-test");

        assertNotNull(result);
        assertEquals("uuid-test", result.getId());
        assertEquals("test@exemple.fr", result.getEmail());
        assertEquals("Jean", result.getPrenom());
        assertEquals("Dupont", result.getNom());
    }

    @Test
    void getUtilisateur_idInconnu_lanceException() {
        when(utilisateurRepository.findById("id-inconnu")).thenReturn(Optional.empty());

        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> authService.getUtilisateur("id-inconnu")
        );

        assertEquals("Utilisateur non trouvé", exception.getMessage());
    }

    // ==================== JWT ====================

    @Test
    void genererToken_retourneTokenValide() {
        when(jwtConfig.getExpirationMs()).thenReturn(86400000L);
        when(jwtConfig.getSecret()).thenReturn("VGhpc0lzQVZlcnlMb25nU2VjcmV0S2V5Rm9ySlRXVGVzdGluZ1B1cnBvc2Vz");

        String token = authService.genererToken(utilisateur);

        assertNotNull(token);
        assertNotNull(authService.parserToken(token));
    }

    @Test
    void parserToken_tokenValide_retourneClaims() {
        when(jwtConfig.getExpirationMs()).thenReturn(86400000L);
        when(jwtConfig.getSecret()).thenReturn("VGhpc0lzQVZlcnlMb25nU2VjcmV0S2V5Rm9ySlRXVGVzdGluZ1B1cnBvc2Vz");

        String token = authService.genererToken(utilisateur);

        var claims = authService.parserToken(token);

        assertEquals("uuid-test", claims.getSubject());
        assertEquals("test@exemple.fr", claims.get("email"));
        assertEquals("CANDIDAT", claims.get("role"));
    }

    // ==================== MAIL CONFIRMATION INSCRIPTION (template 61) ====================

    private InscriptionRequest nouvelleInscriptionCandidat() {
        InscriptionRequest request = new InscriptionRequest();
        request.setEmail("nouveau@exemple.fr");
        request.setMotDePasse("MotDePasse1234!");
        request.setPrenom("Marie");
        request.setNom("Curie");
        request.setRole(RoleUtilisateur.CANDIDAT);
        return request;
    }

    private void stubInscriptionOk() {
        when(utilisateurRepository.existsByEmailIgnoreCaseAndTrim("nouveau@exemple.fr")).thenReturn(false);
        when(passwordEncoder.encode("MotDePasse1234!")).thenReturn("$2a$10$encoded");
        when(utilisateurRepository.save(any(Utilisateur.class))).thenAnswer(invocation -> {
            Utilisateur u = invocation.getArgument(0);
            u.setId("uuid-genere");
            return u;
        });
    }

    @Test
    void inscrire_candidatMailActive_envoieTemplate76AvecLienActivation() throws Exception {
        ReflectionTestUtils.setField(authService, "mailEnabled", true);
        stubInscriptionOk();

        ConnexionResponse result = authService.inscrire(nouvelleInscriptionCandidat());

        assertNotNull(result);
        ArgumentCaptor<Map<String, Object>> paramsCaptor = ArgumentCaptor.forClass(Map.class);
        verify(emailService).sendTemplateEmail(eq("nouveau@exemple.fr"), eq(76), paramsCaptor.capture());
        assertEquals("Marie", paramsCaptor.getValue().get("prenom"));
        assertEquals("Curie", paramsCaptor.getValue().get("nom"));
        String lien = (String) paramsCaptor.getValue().get("lien_activation");
        assertNotNull(lien);
        assertTrue(lien.matches("https://app\\.doctorat\\.gouv\\.fr/activation\\?token=.+"));
    }

    @Test
    void inscrire_directeurInviteMailActive_envoieTemplate76AvecLienActivation() throws Exception {
        ReflectionTestUtils.setField(authService, "mailEnabled", true);
        InscriptionRequest request = nouvelleInscriptionCandidat();
        request.setRole(RoleUtilisateur.DIRECTEUR_THESE);
        when(invitationRepository.existsByEmail("nouveau@exemple.fr")).thenReturn(true);
        stubInscriptionOk();

        authService.inscrire(request);

        ArgumentCaptor<Map<String, Object>> paramsCaptor = ArgumentCaptor.forClass(Map.class);
        verify(emailService).sendTemplateEmail(eq("nouveau@exemple.fr"), eq(76), paramsCaptor.capture());
        String lien = (String) paramsCaptor.getValue().get("lien_activation");
        assertNotNull(lien);
        assertTrue(lien.matches("https://app\\.doctorat\\.gouv\\.fr/activation\\?token=.+"));
    }

    @Test
    void inscrire_candidatMailDesactive_nEnvoiePasDeMail() throws Exception {
        ReflectionTestUtils.setField(authService, "mailEnabled", false);
        stubInscriptionOk();

        authService.inscrire(nouvelleInscriptionCandidat());

        verify(emailService, never()).sendTemplateEmail(anyString(), eq(76), anyMap());
    }

    @Test
    void inscrire_roleNonCandidatSansInvitation_lanceException() throws Exception {
        ReflectionTestUtils.setField(authService, "mailEnabled", true);
        InscriptionRequest request = nouvelleInscriptionCandidat();
        request.setRole(RoleUtilisateur.DIRECTEUR_THESE);
        when(invitationRepository.existsByEmail("nouveau@exemple.fr")).thenReturn(false);

        assertThrows(IllegalArgumentException.class, () -> authService.inscrire(request));
        verify(emailService, never()).sendTemplateEmail(anyString(), anyInt(), anyMap());
    }

    @Test
    void inscrire_rolesPrivilegies_lancentException() {
        for (RoleUtilisateur role : List.of(
                RoleUtilisateur.ADMIN,
                RoleUtilisateur.ECOLE_DOCTORALE,
                RoleUtilisateur.LABORATOIRE)) {
            InscriptionRequest request = nouvelleInscriptionCandidat();
            request.setRole(role);

            assertThrows(IllegalArgumentException.class, () -> authService.inscrire(request));
        }
        verify(utilisateurRepository, never()).save(any(Utilisateur.class));
    }

    @Test
    void inscrire_echecMail_neBloquePasInscription() throws Exception {
        ReflectionTestUtils.setField(authService, "mailEnabled", true);
        stubInscriptionOk();
        doThrow(new RuntimeException("Brevo KO"))
                .when(emailService).sendTemplateEmail(anyString(), eq(76), anyMap());

        ConnexionResponse result = authService.inscrire(nouvelleInscriptionCandidat());

        assertNotNull(result);
        assertNull(result.getToken());
    }

    // ==================== INSCRIPTION COMPLÈTE (multipart) ====================

    private InscriptionCompletRequest nouvelleInscriptionComplexe(String situation, Boolean masterConfirme) {
        InscriptionCompletRequest request = new InscriptionCompletRequest();
        request.setEmail("nouveau@exemple.fr");
        request.setMotDePasse("MotDePasse1234!");
        request.setPrenom("Marie");
        request.setNom("Curie");
        request.setRole(RoleUtilisateur.CANDIDAT);
        request.setDemarche(DemarcheType.DOCTORAT);
        request.setSituation(situation);
        request.setMasterConfirme(masterConfirme);
        return request;
    }

    private void stubInscriptionCompleteOk() {
        stubInscriptionOk();
        when(utilisateurRepository.findById("uuid-genere")).thenReturn(Optional.of(utilisateur));
        when(inscriptionFileService.storePieces(eq("uuid-genere"), any())).thenReturn(List.of("pieces/p1.pdf"));
    }

    @Test
    void inscrireComplet_profilPartenaire_sansCv_neStockePasCv() {
        stubInscriptionCompleteOk();
        InscriptionCompletRequest request = nouvelleInscriptionComplexe("PARTENARIAT_ENTREPRISE", false);

        ConnexionResponse response = authService.inscrireComplet(request, null, null);

        assertNotNull(response);
        verify(inscriptionFileService, never()).storeCv(anyString(), any());
        verify(inscriptionFileService).storePieces(eq("uuid-genere"), any());
        verify(profilCandidatRepository).save(any(ProfilCandidat.class));
    }

    @Test
    void inscrireComplet_profilClassique_avecCv_stockeLeCv() {
        stubInscriptionCompleteOk();
        MockMultipartFile cv = new MockMultipartFile("cv", "cv.pdf", "application/pdf", "%PDF-1.4".getBytes());
        when(inscriptionFileService.storeCv(eq("uuid-genere"), any())).thenReturn("inscription/uuid-genere/cv/x_cv.pdf");
        InscriptionCompletRequest request = nouvelleInscriptionComplexe("MASTER_FRANCE", true);

        ConnexionResponse response = authService.inscrireComplet(request, cv, null);

        assertNotNull(response);
        verify(inscriptionFileService).storeCv(eq("uuid-genere"), any());
    }

    @Test
    void inscrireComplet_masterConfirmeAbsent_normaliseAFaux() {
        stubInscriptionCompleteOk();
        InscriptionCompletRequest request = nouvelleInscriptionComplexe("PARTENARIAT_ORGANISATION", null);
        ArgumentCaptor<ProfilCandidat> profilCaptor = ArgumentCaptor.forClass(ProfilCandidat.class);

        authService.inscrireComplet(request, null, null);

        verify(profilCandidatRepository).save(profilCaptor.capture());
        assertEquals(false, profilCaptor.getValue().getMasterConfirme());
    }

    @Test
    void inscrireComplet_rolesPrivilegies_lancentException() {
        for (RoleUtilisateur role : List.of(
                RoleUtilisateur.ADMIN,
                RoleUtilisateur.ECOLE_DOCTORALE,
                RoleUtilisateur.LABORATOIRE)) {
            InscriptionCompletRequest request = nouvelleInscriptionComplexe("MASTER_FRANCE", true);
            request.setRole(role);

            assertThrows(IllegalArgumentException.class,
                    () -> authService.inscrireComplet(request, null, null));
        }
        verify(utilisateurRepository, never()).save(any(Utilisateur.class));
    }
}
