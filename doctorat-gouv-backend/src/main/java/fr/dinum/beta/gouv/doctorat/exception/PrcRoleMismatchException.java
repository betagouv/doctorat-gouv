package fr.dinum.beta.gouv.doctorat.exception;

/**
 * Exception levee lorsqu'un compte existant (retrouve par prcSub ou par email)
 * a un role different du role demande lors de la connexion PRC (onglet choisi).
 *
 * <p>Exemple : un directeur de these qui se connecte via l'onglet "Demandeur"
 * (role CANDIDAT en session) alors que son compte est DIRECTEUR_THESE.
 * On refuse la connexion plutot que de lier silencieusement ou de transformer le compte.</p>
 *
 * <p>Interceptee par le handler de succes OAuth2 qui renvoie l'utilisateur sur
 * {@code /connexion?erreur=prc_role_mismatch}.</p>
 */
public class PrcRoleMismatchException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public PrcRoleMismatchException(String message) {
        super(message);
    }
}