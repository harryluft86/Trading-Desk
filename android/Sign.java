import com.android.apksig.ApkSigner;

import java.io.File;
import java.io.FileInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Collections;

/** Signiert eine APK (Schema v2, ab Android 7). Aufruf: java Sign <keystore.p12> <alias> <in.apk> <out.apk>; Passwort aus der Umgebungsvariable KS_PASS. */
public class Sign {
    public static void main(String[] a) throws Exception {
        char[] pw = System.getenv("KS_PASS").toCharArray();
        KeyStore ks = KeyStore.getInstance("PKCS12");
        try (FileInputStream in = new FileInputStream(a[0])) { ks.load(in, pw); }
        PrivateKey key = (PrivateKey) ks.getKey(a[1], pw);
        X509Certificate cert = (X509Certificate) ks.getCertificate(a[1]);
        ApkSigner.SignerConfig sc = new ApkSigner.SignerConfig.Builder("TRADING", key, Collections.singletonList(cert)).build();
        new ApkSigner.Builder(Collections.singletonList(sc))
            .setInputApk(new File(a[2]))
            .setOutputApk(new File(a[3]))
            .setMinSdkVersion(24)
            .setV1SigningEnabled(false)  // ab Android 7 reicht v2
            .setV2SigningEnabled(true)
            .build()
            .sign();
        System.out.println("signed " + a[3]);
    }
}
