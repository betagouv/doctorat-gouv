package fr.dinum.beta.gouv.doctorat.service;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.fasterxml.jackson.core.JsonProcessingException;

import fr.dinum.beta.gouv.doctorat.dto.DemandeCandidatDetailResponse;
import fr.dinum.beta.gouv.doctorat.dto.DemandeMiseEnRelationRequest;
import fr.dinum.beta.gouv.doctorat.dto.PropositionTheseDto;
import fr.dinum.beta.gouv.doctorat.dto.TableauDeBordCandidatItemDto;
import fr.dinum.beta.gouv.doctorat.entity.DemandeMiseEnRelation;
import fr.dinum.beta.gouv.doctorat.entity.ProfilCandidat;
import fr.dinum.beta.gouv.doctorat.entity.Utilisateur;
import fr.dinum.beta.gouv.doctorat.enums.StatutDemandeMiseEnRelation;
import fr.dinum.beta.gouv.doctorat.repository.DemandeMiseEnRelationRepository;
import fr.dinum.beta.gouv.doctorat.repository.MessageEchangeRepository;
import fr.dinum.beta.gouv.doctorat.repository.ProfilCandidatRepository;
import fr.dinum.beta.gouv.doctorat.repository.ProfilDirecteurTheseRepository;
import fr.dinum.beta.gouv.doctorat.repository.UtilisateurRepository;
import fr.dinum.beta.gouv.doctorat.service.storage.StoragePort;

@Service
public class DemandeMiseEnRelationService {

    private static final Logger log = LoggerFactory.getLogger(DemandeMiseEnRelationService.class);

    /** Template Brevo de notification du désistement au directeur de thèse. */
    private static final int BREVO_TEMPLATE_DESISTEMENT = 70;

    @Value("${app.mail.enabled:false}")
    private boolean mailEnabled;

    @Value("${app.mail.stub-mailbox:}")
    private String stubMailbox;

    @Value("${app.frontend.base-url:https://app.doctorat.gouv.fr}")
    private String frontendBaseUrl;

    private final PropositionTheseService propositionTheseService;
    private final UtilisateurRepository utilisateurRepository;
    private final DemandeMiseEnRelationRepository demandeRepository;
    private final ProfilCandidatRepository profilCandidatRepository;
    private final ProfilDirecteurTheseRepository profilDtRepository;
    private final MessageEchangeRepository messageRepository;
    private final BrevoEmailService emailService;
    private final StoragePort storage;

    public DemandeMiseEnRelationService(
            PropositionTheseService propositionTheseService,
            UtilisateurRepository utilisateurRepository,
            DemandeMiseEnRelationRepository demandeRepository,
            ProfilCandidatRepository profilCandidatRepository,
            ProfilDirecteurTheseRepository profilDtRepository,
            MessageEchangeRepository messageRepository,
            BrevoEmailService emailService,
            StoragePort storage) {
        this.propositionTheseService = propositionTheseService;
        this.utilisateurRepository = utilisateurRepository;
        this.demandeRepository = demandeRepository;
        this.profilCandidatRepository = profilCandidatRepository;
        this.profilDtRepository = profilDtRepository;
        this.messageRepository = messageRepository;
        this.emailService = emailService;
        this.storage = storage;
    }

    /**
     * Charge la demande existante pour un candidat et une proposition.
     */
    public Optional<DemandeMiseEnRelation> chargerDemande(String userId, long propositionTheseId) {
        return demandeRepository.findByCandidatIdAndPropositionTheseId(userId, propositionTheseId);
    }

    /**
     * Détail d'une demande vue par son candidat : demande, sujet,
     * direction de thèse et candidat. Tous statuts, archivée ou non
     * (lecture seule ; les échanges restent réservés aux acceptées).
     */
    public DemandeCandidatDetailResponse getDemandeDetailCandidat(String userId, Long demandeId) {
        DemandeMiseEnRelation demande = demandeRepository.findByIdAndCandidatId(demandeId, userId)
            .orElseThrow(() -> new IllegalArgumentException("Demande introuvable"));
        PropositionTheseDto these = propositionTheseService.findById(demande.getPropositionTheseId());
        Utilisateur candidat = utilisateurRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException("Utilisateur non trouvé"));
        ProfilCandidat profilCandidat = profilCandidatRepository.findByUtilisateurId(userId).orElse(null);

        DemandeCandidatDetailResponse dto = new DemandeCandidatDetailResponse();
        dto.setId(demande.getId());
        dto.setStatut(demande.getStatut().name());
        dto.setMotivations(demande.getMotivations());
        dto.setRgpdConsent(demande.getRgpdConsent());
        dto.setArchivee(Boolean.TRUE.equals(demande.getArchivee()));
        dto.setDateDemande(demande.getUpdatedAt() != null
            ? demande.getUpdatedAt().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"))
            : null);
        dto.setDateDesistement(demande.getDateDesistement() != null
            ? demande.getDateDesistement().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"))
            : null);
        dto.setDateRefus(demande.getDateRefus() != null
            ? demande.getDateRefus().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"))
            : null);
        dto.setExplicationRefus(demande.getExplicationRefus());

        dto.setPropositionTheseId(these.getId());
        dto.setTitreSujet(these.getTheseTitre());
        dto.setDateMiseEnLigne(these.getDateMiseEnLigne() != null
            ? these.getDateMiseEnLigne().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"))
            : null);
        dto.setDateLimiteCandidature(these.getDateLimiteCandidature() != null
            ? these.getDateLimiteCandidature().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"))
            : null);
        dto.setDateDebutThese(these.getDateDebutThese() != null
            ? these.getDateDebutThese().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd"))
            : null);
        dto.setEtablissement(these.getEtablissementLibelle());
        dto.setEcoleDoctorale(these.getEcoleDoctoraleLibelle());
        dto.setLaboratoire(these.getUniteRechercheLibelle());

        dto.setDirecteurPrenom(these.getDirectionThesePrenom());
        dto.setDirecteurNom(these.getDirectionTheseNom());
        if (these.getDirectionTheseEmail() != null) {
            utilisateurRepository.findByEmailIgnoreCaseAndTrim(these.getDirectionTheseEmail())
                .ifPresent(dt -> dto.setDirecteurPhotoUrl(ProfilService.urlPhoto(dt)));
        }

        String nomComplet = ((candidat.getPrenom() != null ? candidat.getPrenom().trim() + " " : "")
            + (candidat.getNom() != null ? candidat.getNom().trim() : "")).trim();
        dto.setCandidatNom(nomComplet.isEmpty() ? null : nomComplet);
        dto.setCandidatPrenom(candidat.getPrenom());
        dto.setCandidatPhotoUrl(ProfilService.urlPhoto(candidat));
        if (profilCandidat != null) {
            dto.setCandidatSituation(profilCandidat.getSituation());
        }
        return dto;
    }

    /**
     * Liste les demandes du candidat pour le tableau de bord, enrichies
     * avec les données de la thèse.
     * Mapping colonnes : BROUILLON -> Brouillon, CREE -> En attente.
     */
    public List<TableauDeBordCandidatItemDto> listerDemandesParCandidat(String userId) {
        List<DemandeMiseEnRelation> demandes = demandeRepository.findByCandidatIdOrderByUpdatedAtDesc(userId);
        if (demandes.isEmpty()) {
            return List.of();
        }

        List<Long> propositionIds = demandes.stream()
                .map(DemandeMiseEnRelation::getPropositionTheseId)
                .distinct()
                .toList();
        Map<Long, PropositionTheseDto> theses = propositionTheseService.findByIdInAsMap(propositionIds);

        List<TableauDeBordCandidatItemDto> result = new ArrayList<>();
        for (DemandeMiseEnRelation demande : demandes) {
            PropositionTheseDto these = theses.get(demande.getPropositionTheseId());
            if (these == null) {
                log.warn("Thèse {} introuvable pour la demande {}", demande.getPropositionTheseId(), demande.getId());
                continue;
            }
            String encadrantNom = buildEncadrantNom(these);
            TableauDeBordCandidatItemDto item = new TableauDeBordCandidatItemDto(
                    demande.getId(),
                    demande.getPropositionTheseId(),
                    these.getTheseTitre(),
                    these.getEtablissementLibelle(),
                    encadrantNom,
                    demande.getUpdatedAt(),
                    demande.getStatut().name(),
                    Boolean.TRUE.equals(demande.getArchivee())
                        || demande.getStatut() == StatutDemandeMiseEnRelation.REFUSEE);
            item.setNbMessagesNonLus((int) messageRepository
                .countByDemandeIdAndAuteurIdNotAndLuFalse(demande.getId(), userId));
            result.add(item);
        }
        return result;
    }

    /**
     * Archive une demande du candidat. Les lignes existantes sans valeur
     * (archivee NULL) sont traitées comme non archivées.
     * Les demandes acceptées par un DT ne peuvent pas être archivées.
     */
    public DemandeMiseEnRelation archiverDemande(String userId, long demandeId) {
        DemandeMiseEnRelation demande = demandeRepository.findByIdAndCandidatId(demandeId, userId)
                .orElseThrow(() -> new IllegalArgumentException("Demande introuvable"));
        if (demande.getStatut() == StatutDemandeMiseEnRelation.ACCEPTEE) {
            throw new IllegalStateException("Une demande acceptée ne peut pas être archivée");
        }
        demande.setArchivee(Boolean.TRUE);
        demande.setUpdatedAt(LocalDateTime.now());
        DemandeMiseEnRelation saved = demandeRepository.save(demande);
        log.info("Demande archivée (id={}) pour candidat {}", saved.getId(), userId);
        return saved;
    }

    /**
     * Désarchive une demande du candidat : elle réapparaît dans le fil « En cours »
     * du tableau de bord (brouillon, en attente ou mise en relation).
     *
     * <p>Une demande <strong>désistée</strong> ne peut pas être réactivée : seul
     * l'annulation de désistement (outil hors production) la remet en état.</p>
     */
    public DemandeMiseEnRelation desarchiverDemande(String userId, long demandeId) {
        DemandeMiseEnRelation demande = demandeRepository.findByIdAndCandidatId(demandeId, userId)
                .orElseThrow(() -> new IllegalArgumentException("Demande introuvable"));
        if (!Boolean.TRUE.equals(demande.getArchivee())) {
            throw new IllegalStateException("Cette demande n'est pas archivée");
        }
        if (demande.getDateDesistement() != null) {
            throw new IllegalStateException("Une demande désistée ne peut pas être réactivée");
        }
        demande.setArchivee(Boolean.FALSE);
        demande.setUpdatedAt(LocalDateTime.now());
        DemandeMiseEnRelation saved = demandeRepository.save(demande);
        log.info("Demande désarchivée (id={}) pour candidat {}", saved.getId(), userId);
        return saved;
    }

    /**
     * Désistement (« Je ne suis plus intéressé ») : la demande acceptée est
     * archivée (affichée en MISES EN RELATION des archives) avec date et motif,
     * et le directeur de thèse est notifié (template Brevo 70, bouchonné hors production).
     */
    public DemandeMiseEnRelation seDesister(String userId, Long demandeId, String motif) {
        DemandeMiseEnRelation demande = demandeRepository.findByIdAndCandidatId(demandeId, userId)
            .orElseThrow(() -> new IllegalArgumentException("Demande introuvable"));
        if (demande.getStatut() != StatutDemandeMiseEnRelation.ACCEPTEE
            || Boolean.TRUE.equals(demande.getArchivee())) {
            throw new IllegalArgumentException("Demande introuvable");
        }
        String texte = motif != null ? motif.trim() : "";
        if (texte.isEmpty()) {
            throw new IllegalArgumentException("Le motif est obligatoire");
        }
        demande.setArchivee(Boolean.TRUE);
        demande.setDateDesistement(LocalDateTime.now());
        demande.setMotifDesistement(texte.length() > 2000 ? texte.substring(0, 2000) : texte);
        demande.setUpdatedAt(LocalDateTime.now());
        DemandeMiseEnRelation saved = demandeRepository.save(demande);
        log.info("Désistement du candidat {} sur la demande {}", userId, demandeId);

        envoyerMailsDesistement(userId, saved);
        return saved;
    }

    /**
     * Outil hors production : annule un désistement (désarchive, efface
     * date et motif). Refusé en production.
     */
    public DemandeCandidatDetailResponse annulerDesistement(String userId, Long demandeId,
            boolean estProduction) {
        if (estProduction) {
            throw new IllegalStateException("Annulation interdite en production");
        }
        DemandeMiseEnRelation demande = demandeRepository.findByIdAndCandidatId(demandeId, userId)
            .orElseThrow(() -> new IllegalArgumentException("Demande introuvable"));
        if (demande.getStatut() != StatutDemandeMiseEnRelation.ACCEPTEE
            || !Boolean.TRUE.equals(demande.getArchivee())
            || demande.getDateDesistement() == null) {
            throw new IllegalArgumentException("Demande introuvable");
        }
        demande.setArchivee(Boolean.FALSE);
        demande.setDateDesistement(null);
        demande.setMotifDesistement(null);
        demande.setUpdatedAt(LocalDateTime.now());
        demandeRepository.save(demande);
        log.info("Désistement annulé pour la demande {} (candidat {})", demandeId, userId);
        return getDemandeDetailCandidat(userId, demandeId);
    }

    /**
     * Outil hors production : repasse une demande en attente (CREE) à l'état
     * BROUILLON, pour permettre des tests. Refusé en production.
     */
    public DemandeCandidatDetailResponse repasserEnBrouillon(String userId, Long demandeId,
            boolean estProduction) {
        if (estProduction) {
            throw new IllegalStateException("Repassage en brouillon interdit en production");
        }
        DemandeMiseEnRelation demande = demandeRepository.findByIdAndCandidatId(demandeId, userId)
                .orElseThrow(() -> new IllegalArgumentException("Demande introuvable"));
        if (demande.getStatut() != StatutDemandeMiseEnRelation.CREE) {
            throw new IllegalArgumentException("Demande introuvable");
        }
        demande.setStatut(StatutDemandeMiseEnRelation.BROUILLON);
        demande.setUpdatedAt(LocalDateTime.now());
        demandeRepository.save(demande);
        log.info("Demande {} repassée en brouillon pour le candidat {}", demandeId, userId);
        return getDemandeDetailCandidat(userId, demandeId);
    }

    /**
     * Notification du directeur de thèse du désistement du candidat
     * (template Brevo 70 : civilité et nom du DT, nom du candidat, titre du sujet
     * et motif du désistement). Hors production, le destinataire réel est remplacé
     * par MAIL_STUB_MAILBOX (même principe que les mails 31/32).
     * L'échec d'envoi ne bloque jamais le désistement.
     */
    private void envoyerMailsDesistement(String userId, DemandeMiseEnRelation demande) {
        try {
            PropositionTheseDto these = propositionTheseService.findById(demande.getPropositionTheseId());
            Utilisateur candidat = utilisateurRepository.findById(userId).orElse(null);
            if (candidat == null) {
                log.warn("Candidat {} introuvable : mail de désistement non envoyé pour la demande {}",
                    userId, demande.getId());
                return;
            }

            String destinataire = these.getDirectionTheseEmail();
            String civilite = "";
            String nomDirecteur = "";
            if (destinataire != null && !destinataire.isBlank()) {
                Optional<Utilisateur> directeur =
                    utilisateurRepository.findByEmailIgnoreCaseAndTrim(destinataire.trim());
                if (directeur.isPresent()) {
                    Utilisateur dt = directeur.get();
                    nomDirecteur = nomComplet(dt);
                    civilite = profilDtRepository.findByUtilisateurId(dt.getId())
                        .map(p -> p.getCivilite() != null ? p.getCivilite().trim() : "")
                        .orElse("");
                }
            }
            if (nomDirecteur.isEmpty()) {
                // Repli sur les données ADUM / AMETHIS de la proposition de thèse.
                String encadrant = buildEncadrantNom(these);
                nomDirecteur = "—".equals(encadrant) ? "" : encadrant;
            }

            if (!mailEnabled) {
                if (stubMailbox == null || stubMailbox.isBlank()) {
                    log.warn("Mode DEV : mail de désistement non envoyé (boîte bouchon non configurée) pour la demande {}",
                        demande.getId());
                    return;
                }
                destinataire = stubMailbox.trim();
                log.info("Mode DEV : mail de désistement de la demande {} bouchonné vers {}",
                    demande.getId(), destinataire);
            }

            if (!isValidEmail(destinataire)) {
                log.warn("Email du directeur de thèse invalide ou absent pour la demande {}", demande.getId());
                return;
            }

            Map<String, Object> params = new HashMap<>();
            params.put("civilite", civilite);
            params.put("nom", nomDirecteur);
            params.put("nom_candidat", nomComplet(candidat));
            params.put("titre_sujet", these.getTheseTitre() != null ? these.getTheseTitre() : "");
            params.put("motif_desistement",
                demande.getMotifDesistement() != null ? demande.getMotifDesistement() : "");

            emailService.sendTemplateEmail(destinataire, BREVO_TEMPLATE_DESISTEMENT, params);
            log.info("Mail de désistement envoyé au directeur de thèse {} pour la demande {}",
                destinataire, demande.getId());
        } catch (Exception e) {
            log.error("Erreur lors de l'envoi du mail de désistement pour la demande {}", demande.getId(), e);
        }
    }

    private String nomComplet(Utilisateur utilisateur) {
        String prenom = utilisateur.getPrenom() != null ? utilisateur.getPrenom().trim() : "";
        String nom = utilisateur.getNom() != null ? utilisateur.getNom().trim() : "";
        return (prenom + " " + nom).trim();
    }

    private String buildEncadrantNom(PropositionTheseDto these) {
        String prenom = these.getDirectionThesePrenom() != null ? these.getDirectionThesePrenom().trim() : "";
        String nom = these.getDirectionTheseNom() != null ? these.getDirectionTheseNom().trim() : "";
        String fullName = (prenom + " " + nom).trim();
        return fullName.isEmpty() ? "—" : fullName;
    }

    /**
     * Sauvegarde ou met à jour la demande en statut BROUILLON.
     */
    /**
     * Ticket 196 : fige sur la demande les documents joints choisis par le candidat.
     * Les objets sont copiés sous des clés propres à la demande : modifier le profil
     * ensuite (ou supprimer l'objet source) n'affecte pas cette demande.
     */
    private void figerDocuments(DemandeMiseEnRelation demande, String userId,
                                DemandeMiseEnRelationRequest request,
                                List<MultipartFile> documents) {
        ProfilCandidat profil = profilCandidatRepository.findByUtilisateurId(userId).orElse(null);
        List<String> pieceKeys = new ArrayList<>();

        // Le nom de la pièce du FormData porte l'emplacement : "cv", "piece_<index>",
        // ou "document" pour un nouveau document propre à la demande.
        Map<String, MultipartFile> parEmplacement = new HashMap<>();
        if (documents != null) {
            for (MultipartFile fichier : documents) {
                if (fichier == null || fichier.isEmpty()) {
                    continue;
                }
                String emplacement = fichier.getOriginalFilename() == null
                        ? "document" : fichier.getOriginalFilename();
                parEmplacement.put(emplacement, fichier);
            }
        }

        // CV : remplacement s'il y en a un, sinon copie du profil.
        MultipartFile cvRemplace = parEmplacement.get("cv");
        if (cvRemplace != null) {
            demande.setCvKey(stockerDocumentDemande(cvRemplace));
        } else if (!Boolean.FALSE.equals(request.getCvSelectionne())
                && profil != null && profil.getCvFilename() != null && !profil.getCvFilename().isBlank()) {
            String cible = "demandes/" + UUID.randomUUID() + "/cv" + suffixePdf(profil.getCvFilename());
            storage.copy(profil.getCvFilename(), cible);
            demande.setCvKey(cible);
        }

        // Pièces : dans l'ordre des index du profil.
        if (profil != null && profil.getPiecesFilenames() != null) {
            for (int i = 0; i < profil.getPiecesFilenames().size(); i++) {
                MultipartFile remplacement = parEmplacement.get("piece_" + i);
                if (remplacement != null) {
                    pieceKeys.add(stockerDocumentDemande(remplacement));
                    continue;
                }
                if (request.getPiecesSelectionnees() != null
                        && !request.getPiecesSelectionnees().contains(i)) {
                    continue;
                }
                String source = profil.getPiecesFilenames().get(i);
                if (source == null || source.isBlank()) {
                    continue;
                }
                String cible = "demandes/" + UUID.randomUUID() + "/piece" + suffixePdf(source);
                storage.copy(source, cible);
                pieceKeys.add(cible);
            }
        }

        // Nouveaux documents (sans emplacement particulier).
        for (Map.Entry<String, MultipartFile> entry : parEmplacement.entrySet()) {
            String emplacement = entry.getKey();
            if ("cv".equals(emplacement) || emplacement.startsWith("piece_")) {
                continue;
            }
            pieceKeys.add(stockerDocumentDemande(entry.getValue()));
        }

        demande.setPieceKeys(pieceKeys);
    }

    /**
     * Stocke un document joint sous une clé propre à la demande, après validation
     * du format PDF (magic bytes) et de la taille (5 Mo).
     */
    private String stockerDocumentDemande(MultipartFile fichier) {
        if (fichier.getSize() > 5 * 1024 * 1024L) {
            throw new IllegalArgumentException("Un document joint dépasse 5 Mo");
        }
        final byte[] contenu;
        try {
            contenu = fichier.getBytes();
        } catch (IOException e) {
            throw new IllegalStateException("Lecture du document joint impossible", e);
        }
        if (contenu.length < 5 || contenu[0] != '%' || contenu[1] != 'P'
                || contenu[2] != 'D' || contenu[3] != 'F' || contenu[4] != '-') {
            throw new IllegalArgumentException("Le format PDF est requis pour les documents joints");
        }
        String nom = fichier.getOriginalFilename() == null ? "document.pdf" : fichier.getOriginalFilename();
        String cible = "demandes/" + UUID.randomUUID() + "/piece_" + nom.replaceAll("[^a-zA-Z0-9._-]", "_");
        storage.store(cible, contenu, "application/pdf");
        return cible;
    }

    private static String suffixePdf(String key) {
        String nom = StoragePort.displayName(key);
        return nom != null && nom.toLowerCase().endsWith(".pdf") ? "_" + nom : ".pdf";
    }

    /**
     * Bloque la création / l'envoi d'une demande quand la direction de thèse a
     * fermé les demandes de mise en relation sur ce sujet (ticket 235).
     * Les demandes existantes ne sont ni supprimées ni modifiées.
     */
    private void verifierDemandesOuvertes(Long propositionTheseId) {
        PropositionTheseDto these = propositionTheseService.findById(propositionTheseId);
        if (these != null && Boolean.FALSE.equals(these.getAccepteDemandesMiseEnRelation())) {
            throw new IllegalArgumentException("Ce sujet n'accepte plus de demandes de mise en relation.");
        }
    }

    public DemandeMiseEnRelation sauvegarderBrouillon(String userId, DemandeMiseEnRelationRequest request,
                                                       List<MultipartFile> nouveauxDocuments) {
        verifierDemandesOuvertes(request.getIdPropositionThese());
        Optional<DemandeMiseEnRelation> existing = demandeRepository
                .findByCandidatIdAndPropositionTheseId(userId, request.getIdPropositionThese());

        DemandeMiseEnRelation demande;
        if (existing.isPresent()) {
            demande = existing.get();
            if (demande.getStatut() == StatutDemandeMiseEnRelation.CREE) {
                throw new IllegalArgumentException(
                        "Une demande a déjà été envoyée pour cette thèse. Impossible de modifier le brouillon.");
            }
            // Ticket 212 : un seul dossier par candidat et par sujet. Une demande
            // refusée ou acceptée ne doit jamais être écrasée par un nouveau brouillon.
            if (demande.getStatut() != StatutDemandeMiseEnRelation.BROUILLON) {
                throw new IllegalArgumentException(
                        "Vous avez déjà fait une demande pour ce sujet. Impossible de la modifier.");
            }
            demande.setMotivations(request.getMotivations());
            demande.setRgpdConsent(request.getRgpdConsent());
            demande.setUpdatedAt(LocalDateTime.now());
        } else {
            demande = new DemandeMiseEnRelation(
                    userId,
                    request.getIdPropositionThese(),
                    request.getMotivations(),
                    request.getRgpdConsent(),
                    StatutDemandeMiseEnRelation.BROUILLON);
        }

        DemandeMiseEnRelation saved = demandeRepository.save(demande);
        figerDocuments(saved, userId, request, nouveauxDocuments);
        saved = demandeRepository.save(saved);
        log.info("Brouillon sauvegardé (id={}) pour candidat {} et thèse {}",
                saved.getId(), userId, request.getIdPropositionThese());
        return saved;
    }

    /**
     * Met à jour la demande en statut CREE et envoie les emails.
     */
    public void envoyerDemande(String userId, DemandeMiseEnRelationRequest request,
                               List<MultipartFile> nouveauxDocuments) {
        verifierDemandesOuvertes(request.getIdPropositionThese());
        Optional<DemandeMiseEnRelation> existing = demandeRepository
                .findByCandidatIdAndPropositionTheseId(userId, request.getIdPropositionThese());

        DemandeMiseEnRelation demande;
        if (existing.isPresent()) {
            demande = existing.get();
            if (demande.getStatut() == StatutDemandeMiseEnRelation.CREE) {
                throw new IllegalArgumentException("Une demande a déjà été envoyée pour cette thèse.");
            }
            if (demande.getStatut() != StatutDemandeMiseEnRelation.BROUILLON) {
                throw new IllegalArgumentException(
                        "Cette demande a déjà été traitée et ne peut pas être renvoyée.");
            }
            demande.setMotivations(request.getMotivations());
            demande.setRgpdConsent(request.getRgpdConsent());
            demande.setStatut(StatutDemandeMiseEnRelation.CREE);
            demande.setUpdatedAt(LocalDateTime.now());
        } else {
            demande = new DemandeMiseEnRelation(
                    userId,
                    request.getIdPropositionThese(),
                    request.getMotivations(),
                    request.getRgpdConsent(),
                    StatutDemandeMiseEnRelation.CREE);
        }

        demandeRepository.save(demande);
        figerDocuments(demande, userId, request, nouveauxDocuments);
        demandeRepository.save(demande);
        log.info("Demande envoyée (id={}) pour candidat {} et thèse {}",
                demande.getId(), userId, request.getIdPropositionThese());

        // Récupérer les données pour les emails
        Utilisateur candidat = utilisateurRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("Utilisateur non trouvé"));
        PropositionTheseDto these = propositionTheseService.findById(request.getIdPropositionThese());

        String destinataireEncadrant = these.getDirectionTheseEmail();
        String destinataireCandidat = candidat.getEmail();

        if (!mailEnabled) {
            if (stubMailbox == null || stubMailbox.isBlank()) {
                log.warn("Mode DEV : mails de demande non envoyés (boîte bouchon non configurée)");
                return;
            }
            destinataireEncadrant = stubMailbox.trim();
            destinataireCandidat = stubMailbox.trim();
            log.info("Mode DEV : mails de demande bouchonnés vers {}", stubMailbox);
        }

        envoyerMailEncadrant(candidat, these, request, destinataireEncadrant);
        envoyerMailCandidat(candidat, these, destinataireCandidat);
    }

    private void envoyerMailEncadrant(Utilisateur candidat, PropositionTheseDto these,
            DemandeMiseEnRelationRequest request, String destinataire) {
        log.info("Préparation du mail de demande de mise en relation pour l'encadrant");

        Map<String, Object> params = new HashMap<>();
        params.put("prenom_candidat", candidat.getPrenom());
        params.put("nom_candidat", candidat.getNom());
        params.put("email_candidat", candidat.getEmail());
        params.put("titre_sujet", these.getTheseTitre());
        params.put("motivation", request.getMotivations());
        params.put("nom_plateforme", "Doctorat.gouv");

        String urlSujet = String.format("%s/proposition?id=%s", frontendBaseUrl, these.getId());
        params.put("url_sujet", urlSujet);

        try {
            if (isValidEmail(destinataire)) {
                emailService.sendTemplateEmail(destinataire, 31, params);
                log.info("Mail de demande de mise en relation envoyé à l'encadrant {}",
                        destinataire);
            } else {
                log.warn("Email encadrant invalide ou absent pour la thèse {}", these.getId());
            }
        } catch (JsonProcessingException e) {
            log.error("Erreur lors de l'envoi du mail à l'encadrant", e);
        }
    }

    private void envoyerMailCandidat(Utilisateur candidat, PropositionTheseDto these, String destinataire) {
        log.info("Préparation du mail de confirmation pour le candidat");

        Map<String, Object> params = new HashMap<>();
        params.put("prenom", candidat.getPrenom());
        params.put("titre_sujet", these.getTheseTitre());
        params.put("nom_plateforme", "Doctorat.gouv");
        params.put("url_sujet",
                String.format("%s/proposition?id=%s", frontendBaseUrl, these.getId()));

        try {
            if (isValidEmail(destinataire)) {
                emailService.sendTemplateEmail(destinataire, 32, params);
                log.info("Mail de confirmation envoyé au candidat {}", destinataire);
            }
        } catch (JsonProcessingException e) {
            log.error("Erreur lors de l'envoi du mail de confirmation au candidat", e);
        }
    }

    private boolean isValidEmail(String email) {
        return email != null && !email.isBlank() && email.matches("^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+$");
    }
}
