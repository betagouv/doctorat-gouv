package fr.dinum.beta.gouv.doctorat.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import fr.dinum.beta.gouv.doctorat.entity.InvitationDirecteurThese;
import fr.dinum.beta.gouv.doctorat.entity.PropositionThese;
import fr.dinum.beta.gouv.doctorat.enums.DomaineScientifique;
import fr.dinum.beta.gouv.doctorat.enums.SourceThese;
import fr.dinum.beta.gouv.doctorat.repository.InvitationDirecteurTheseRepository;
import fr.dinum.beta.gouv.doctorat.repository.PropositionTheseRepository;
import fr.dinum.beta.gouv.doctorat.util.EmailUtils;

/**
 * Complète le profil d'un directeur de thèse à partir des sujets ADUM / Amethis
 * déjà enregistrés, lors de la création de son compte via PRC.
 *
 * <p><strong>Règle de sécurité :</strong> seuls les sujets où l'e-mail figure en
 * {@code directionTheseEmail} sont exploités. Un e-mail présent uniquement en
 * {@code codirectionTheseEmail} ne donne accès à aucune métadonnée du directeur
 * principal (établissement, école doctorale, laboratoire, domaine).</p>
 *
 * <p><strong>Priorité :</strong> le sujet ayant déclenché l'invitation est utilisé
 * en premier, même s'il est désormais inactif ou enregistré sous une autre adresse
 * (l'invitation a été envoyée avant une éventuelle mise à jour du flux ADUM/Amethis).
 * À défaut, les sujets actifs dont le directeur principal porte cet e-mail sont
 * utilisés, du plus récent au plus ancien.</p>
 */
@Service
public class ProfilDtEnrichmentService {

    private static final Logger log = LoggerFactory.getLogger(ProfilDtEnrichmentService.class);

    /** Longueur des colonnes {@code etablissement}, {@code laboratoire}, {@code ecoleDoctorale}. */
    private static final int LONGUEUR_MAX_CHAMP = 255;

    private final PropositionTheseRepository propositionTheseRepository;
    private final InvitationDirecteurTheseRepository invitationRepository;

    public ProfilDtEnrichmentService(PropositionTheseRepository propositionTheseRepository,
                                     InvitationDirecteurTheseRepository invitationRepository) {
        this.propositionTheseRepository = propositionTheseRepository;
        this.invitationRepository = invitationRepository;
    }

    /** Données de profil issues des sujets, prêtes à être persistées. */
    public record DonneesProfilDt(String etablissement,
                                  String ecoleDoctorale,
                                  String laboratoire,
                                  List<String> domainesScientifiques,
                                  String orcid) {

        public static DonneesProfilDt vide() {
            return new DonneesProfilDt(null, null, null, List.of(), null);
        }
    }

    /**
     * Recherche les métadonnées exploitables pour l'e-mail du directeur principal.
     *
     * @param email                  e-mail du compte créé via PRC
     * @param propositionInvitationId sujet ayant déclenché l'invitation (peut être null)
     * @return données trouvées, ou des données vides si aucun sujet exploitable
     */
    public DonneesProfilDt enrichir(String email, Long propositionInvitationId) {
        String emailNorm = EmailUtils.normalize(email);
        if (emailNorm == null) {
            return DonneesProfilDt.vide();
        }

        List<PropositionThese> sujets = new ArrayList<>();
        Set<Long> dejaAjoutes = new HashSet<>();

        // 1. Sujet de l'invitation : source de vérité, prioritaire.
        if (propositionInvitationId != null) {
            Optional<PropositionThese> sujetInvitation = propositionTheseRepository.findById(propositionInvitationId);
            if (sujetInvitation.isPresent()) {
                PropositionThese p = sujetInvitation.get();
                if (estAdumOuAmethis(p) && estDirecteurPrincipal(p, emailNorm)) {
                    ajouter(sujets, dejaAjoutes, p);
                } else {
                    log.warn("Sujet d'invitation {} ignoré pour {} : source={} directeurPrincipal={}",
                            propositionInvitationId, emailNorm,
                            p.getSource(), estDirecteurPrincipal(p, emailNorm));
                }
            } else {
                log.warn("Sujet d'invitation {} introuvable pour {}", propositionInvitationId, emailNorm);
            }
        }

        // 2. Repli : sujets actifs du directeur principal, du plus récent au plus ancien.
        // La requête ne interroge QUE directionTheseEmail (jamais codirectionTheseEmail).
        List<PropositionThese> parEmail = propositionTheseRepository.findByDirectionTheseEmail(emailNorm);
        if (parEmail != null) {
            parEmail.stream()
                    .filter(this::estAdumOuAmethis)
                    .filter(p -> estDirecteurPrincipal(p, emailNorm))
                    .filter(p -> p.getActive() == null || Boolean.TRUE.equals(p.getActive()))
                    .sorted(comparateurPlusRecent())
                    .forEach(p -> ajouter(sujets, dejaAjoutes, p));
        }

        String etablissement = premierNonVide(sujets, PropositionThese::getEtablissementLibelle);
        String ecoleDoctorale = premierNonVide(sujets, PropositionThese::getEcoleDoctoraleLibelle);
        String laboratoire = premierNonVide(sujets, PropositionThese::getUniteRechercheLibelle);
        String domaineBrut = premierNonVide(sujets, PropositionThese::getDomaineScientifique);
        String orcid = premierNonVide(sujets, PropositionThese::getDirectionTheseOrcid);

        List<String> domaines = domaineBrut == null ? List.of() : List.of(libelleDomaine(domaineBrut));

        if (!sujets.isEmpty() && (etablissement != null || ecoleDoctorale != null || laboratoire != null)) {
            log.info("Complétion profil DT pour {} depuis le sujet {} (source={}) : établissement={}, école={}, laboratoire={}",
                    emailNorm, sujets.get(0).getId(), sujets.get(0).getSource(),
                    etablissement, ecoleDoctorale, laboratoire);
        } else {
            log.warn("Aucune métadonnée exploitable trouvée pour {} (sujets retenus : {})", emailNorm, sujets.size());
        }

        return new DonneesProfilDt(
                tronquer(etablissement),
                tronquer(ecoleDoctorale),
                tronquer(laboratoire),
                domaines,
                orcid != null && orcid.length() > 30 ? orcid.substring(0, 30) : orcid);
    }

    /**
     * Variante pratique pour les appelants qui n'ont pas encore chargé l'invitation.
     * La recherche par e-mail dans la table des invitations reste ainsi dans un seul composant.
     */
    public DonneesProfilDt enrichirDepuisInvitation(String email) {
        String emailNorm = EmailUtils.normalize(email);
        Long propositionInvitationId = null;
        if (emailNorm != null) {
            propositionInvitationId = invitationRepository.findByEmail(emailNorm)
                    .map(InvitationDirecteurThese::getPropositionTheseId)
                    .orElse(null);
        }
        return enrichir(email, propositionInvitationId);
    }

    private boolean estAdumOuAmethis(PropositionThese p) {
        SourceThese source = p.getSource();
        return source == SourceThese.ADUM || source == SourceThese.AMETHIS;
    }

    /** Vérification défensive : même le sujet d'invitation doit avoir notre e-mail en direction principale. */
    private boolean estDirecteurPrincipal(PropositionThese p, String emailNorm) {
        return emailNorm.equals(EmailUtils.normalize(p.getDirectionTheseEmail()));
    }

    private static void ajouter(List<PropositionThese> sujets, Set<Long> dejaAjoutes, PropositionThese p) {
        if (p.getId() != null && !dejaAjoutes.add(p.getId())) {
            return;
        }
        sujets.add(p);
    }

    private static Comparator<PropositionThese> comparateurPlusRecent() {
        return Comparator
                .comparing(PropositionThese::getDateMaj, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(PropositionThese::getAnnee, Comparator.nullsLast(Comparator.reverseOrder()));
    }

    private static String premierNonVide(List<PropositionThese> sujets,
                                         java.util.function.Function<PropositionThese, String> getter) {
        for (PropositionThese p : sujets) {
            String valeur = getter.apply(p);
            if (valeur != null && !valeur.isBlank()) {
                return valeur.trim();
            }
        }
        return null;
    }

    /** Les sujets stockent un code (ex : "9") ; le profil attend un libellé. */
    private static String libelleDomaine(String domaineBrut) {
        String libelle = DomaineScientifique.labelFromCode(domaineBrut.trim());
        return libelle != null ? libelle : domaineBrut.trim();
    }

    private static String tronquer(String valeur) {
        if (valeur == null) {
            return null;
        }
        return valeur.length() > LONGUEUR_MAX_CHAMP ? valeur.substring(0, LONGUEUR_MAX_CHAMP) : valeur;
    }
}
