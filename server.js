const express = require('express');
const mysql = require('mysql2/promise');

const app = express();
app.use(express.json());

const dbConfig = {
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'magasin_db'
};

let connection;

async function initializeDatabase() {
  try {
    const tempConnection = await mysql.createConnection({
      host: 'localhost',
      user: 'root',
      password: ''
    });

    await tempConnection.execute('CREATE DATABASE IF NOT EXISTS magasin_db');
    await tempConnection.end();

    connection = await mysql.createConnection(dbConfig);

    await connection.execute(`
      CREATE TABLE IF NOT EXISTS produits (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nom VARCHAR(100) NOT NULL,
        prix DECIMAL(10,2) NOT NULL,
        quantite INT NOT NULL,
        categorie VARCHAR(50) NOT NULL,
        date_ajout TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const [rows] = await connection.execute('SELECT COUNT(*) as count FROM produits');
    if (rows[0].count === 0) {
      const testData = [
        ['Cahier 100 pages', 500, 50, 'Fourniture'],
        ['Stylo bleu', 150, 100, 'Fourniture'],
        ['Sac à dos', 15000, 20, 'Accessoire'],
        ['Règle 30cm', 200, 0, 'Fourniture'],
        ['Calculatrice scientifique', 8000, 15, 'Électronique'],
        ['Crayon HB', 100, 200, 'Fourniture']
      ];

      for (const data of testData) {
        await connection.execute(
          'INSERT INTO produits (nom, prix, quantite, categorie) VALUES (?, ?, ?, ?)',
          data
        );
      }
    }

    console.log('Connexion à la base de données établie avec succès.');
  } catch (error) {
    console.error('Erreur de connexion à la base de données:', error);
    process.exit(1);
  }
}

initializeDatabase();

app.post('/produits', async (req, res) => {
  const { nom, prix, quantite, categorie } = req.body;

  if (!nom || !prix || quantite === undefined || !categorie) {
    return res.status(400).json({ error: 'Tous les champs sont obligatoires' });
  }

  if (prix <= 0) {
    return res.status(400).json({ error: 'Le prix doit être supérieur à 0' });
  }

  if (quantite < 0) {
    return res.status(400).json({ error: 'La quantité ne peut pas être négative' });
  }

  try {
    const [result] = await connection.execute(
      'INSERT INTO produits (nom, prix, quantite, categorie) VALUES (?, ?, ?, ?)',
      [nom, prix, quantite, categorie]
    );
    res.status(201).json({ id: result.insertId, nom, prix, quantite, categorie });
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

app.get('/produits', async (req, res) => {
  try {
    const [rows] = await connection.execute('SELECT * FROM produits');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

app.get('/produits/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await connection.execute('SELECT * FROM produits WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Produit non trouvé' });
    }
    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

app.get('/produits/recherche', async (req, res) => {
  const { categorie, prix_min, prix_max, en_stock } = req.query;

  let query = 'SELECT * FROM produits WHERE 1=1';
  const params = [];

  if (categorie) {
    query += ' AND categorie = ?';
    params.push(categorie);
  }

  if (prix_min) {
    query += ' AND prix >= ?';
    params.push(parseFloat(prix_min));
  }

  if (prix_max) {
    query += ' AND prix <= ?';
    params.push(parseFloat(prix_max));
  }

  if (en_stock === 'true') {
    query += ' AND quantite > 0';
  }

  try {
    const [rows] = await connection.execute(query, params);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

app.put('/produits/:id', async (req, res) => {
  const { id } = req.params;
  const { nom, prix, quantite, categorie } = req.body;

  if (!nom || !prix || quantite === undefined || !categorie) {
    return res.status(400).json({ error: 'Tous les champs sont obligatoires' });
  }

  if (prix <= 0) {
    return res.status(400).json({ error: 'Le prix doit être supérieur à 0' });
  }

  if (quantite < 0) {
    return res.status(400).json({ error: 'La quantité ne peut pas être négative' });
  }

  try {
    const [result] = await connection.execute(
      'UPDATE produits SET nom = ?, prix = ?, quantite = ?, categorie = ? WHERE id = ?',
      [nom, prix, quantite, categorie, id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Produit non trouvé' });
    }
    res.json({ id: parseInt(id), nom, prix, quantite, categorie });
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

app.delete('/produits/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await connection.execute('SELECT quantite FROM produits WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Produit non trouvé' });
    }
    if (rows[0].quantite > 0) {
      return res.status(400).json({ error: 'Impossible de supprimer un produit en stock' });
    }
    await connection.execute('DELETE FROM produits WHERE id = ?', [id]);
    res.json({ message: 'Produit supprimé' });
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

app.get('/statistiques', async (req, res) => {
  try {
    const [totalProduits] = await connection.execute('SELECT COUNT(*) as total FROM produits');
    const [totalArticles] = await connection.execute('SELECT SUM(quantite) as total FROM produits');
    const [valeurStock] = await connection.execute('SELECT SUM(prix * quantite) as total FROM produits');
    const [prixMoyen] = await connection.execute('SELECT AVG(prix) as moyenne FROM produits');
    const [rupture] = await connection.execute('SELECT COUNT(*) as total FROM produits WHERE quantite = 0');

    res.json({
      total_produits: totalProduits[0].total,
      total_articles_en_stock: totalArticles[0].total || 0,
      valeur_stock_fcfa: valeurStock[0].total || 0,
      prix_moyen_fcfa: Math.round(prixMoyen[0].moyenne || 0),
      produits_rupture_stock: rupture[0].total
    });
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

app.listen(3000, () => {
  console.log('Serveur démarré sur le port 3000');
});
